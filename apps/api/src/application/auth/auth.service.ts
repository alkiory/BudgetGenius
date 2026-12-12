import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { RedisService } from '@infrastructure/config/redis.service';
import {
  User,
  UserRole,
  BCRYPT_COST,
  normalizeEmail,
} from '@domain/user/user.entity';
import { LoggingService } from '@infrastructure/log/logger.service';
import { PasswordResetRepository } from '@adapters/auth/persistence/password-reset.repository';
import { ForgotPasswordDto } from '@application/auth/dto/forgot-password.dto';
import { ResetPasswordDto } from '@application/auth/dto/reset-password.dto';
import { randomBytes } from 'crypto';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { DataSource } from 'typeorm';
import { ResendMailerService } from '@infrastructure/mail/resend-mailer.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import { resolveOperatorEmail } from '@application/user/operator-email';
import { TokenEpochService } from './token-epoch.service';
import { blacklistKeyForToken } from '@infrastructure/config/strategy/jwt.strategy';
import {
  DEFAULT_PUBLIC_SITE_URL,
  LEGACY_PUBLIC_SITE_URLS,
} from '../../config/brand';

/** Per-email brute-force protection. Anything tighter would block legitimate users
 *  who mistype; anything looser would not stop a credential-stuffing script. */
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_SECONDS = 15 * 60;

/** Password-reset token TTL. Long enough for the user to find the email and
 *  click the link; short enough that a leaked URL is useless after a few hours. */
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

/** Half-open interval for the anti-enumeration timing jitter on
 *  `requestPasswordReset`. We await this delay on every request so the
 *  attacker cannot distinguish "user exists" from "user doesn't exist"
 *  by response-time deltas (the findByEmail + DB lookup on the hit
 *  branch would otherwise be measurably slower than the miss branch).
 *
 *  ~100 ms per request is acceptable because forgot-password is a
 *  low-traffic endpoint. Do NOT move this INTO the rejection branch
 *  — that re-introduces the timing oracle. The sleep MUST run BEFORE
 *  any branching on user existence. */
const RESET_TIMING_JITTER_MS_LO = 60;
const RESET_TIMING_JITTER_MS_HI = 120;

/** Wait a small randomised interval to flatten out timing oracles. */
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Postgres `unique_violation`, raised by the UNIQUE index on `LOWER(email)`. */
const PG_UNIQUE_VIOLATION = '23505';

/** Single message for both signup paths (email + Google) on the same race. */
const EMAIL_ALREADY_IN_USE = '⚠️ Email already in use';

/**
 * JWTs carry their purpose so a refresh credential can never be replayed as
 * a bearer access token (and vice versa). The two used to share identical
 * claims and lifetimes, which made a stolen refresh token valid on every
 * protected route.
 */
const ACCESS_TOKEN_TYPE = 'access';
const REFRESH_TOKEN_TYPE = 'refresh';

/**
 * Confirmation links are signed JWTs rather than stored rows: the only effect
 * of opening one is stamping `users.emailVerifiedAt`, so a replay inside the
 * window is harmless and the flow needs no extra table. The `typ` claim keeps
 * an access/refresh token from being replayed as a confirmation link.
 */
const EMAIL_VERIFY_TOKEN_TYPE = 'email-verify';
const EMAIL_VERIFY_TOKEN_TTL = '24h';

/** Same 400 for a tampered, expired or wrongly-typed link. */
const INVALID_VERIFICATION_LINK = '🛑 Verification link is invalid or expired';
type SessionUser = { id: number; email: string; role: string };

/**
 * TypeORM wraps driver errors in `QueryFailedError`; the SQLSTATE lives both on
 * the wrapper and on `driverError` depending on the path, so check both.
 */
function isUniqueViolation(error: unknown): boolean {
  const err = error as { code?: string; driverError?: { code?: string } };
  return (
    err?.code === PG_UNIQUE_VIOLATION ||
    err?.driverError?.code === PG_UNIQUE_VIOLATION
  );
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepositoryImpl,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly logger: LoggingService,
    private readonly passwordResetRepository: PasswordResetRepository,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly mailer: ResendMailerService,
    private readonly userSettingsService: UserSettingsService,
    private readonly tokenEpoch: TokenEpochService,
  ) {}

  findOne(email: string) {
    return this.userRepository.findByEmail(email);
  }

  async signup(dto: {
    name: string;
    surname?: string;
    email: string;
    password: string;
    authProvider: 'email' | 'google';
    role: string;
  }): Promise<{
    accessToken: string;
    refreshToken: string;
    user: User;
    isNewUser: boolean;
  }> {
    const existingUser = await this.userRepository.findByEmail(dto.email);

    if (existingUser) {
      // Social-only account: no email/password set, so we cannot log them
      // in via this endpoint.
      if (!existingUser.password) {
        // Same code as the password login: both forms send the visitor to the
        // Google button, and the SPA translates it into the reader's language.
        throw new ConflictException({
          message:
            '⚠️ This email has a Google account and no password. Sign in with the "Google" button.',
          code: 'PASSWORD_NOT_SET',
        });
      }

      // Same password → idempotent retry → log them in.
      const passwordMatches = await bcrypt.compare(
        dto.password,
        existingUser.password,
      );
      if (!passwordMatches) {
        throw new ConflictException('⚠️ Email already in use');
      }

      // v1.7.2 — defense-in-depth. Even though the `signup` new-user
      // branch eagerly seeds `user_settings` with
      // `hasCompletedOnboarding: false`, the existing-user branch
      // previously skipped that step (the row was assumed to exist).
      // The v1.7.2 production regression surfaced because a user
      // whose `users` row was hard-deleted (e.g. via the danger-zone
      // button that previously was a 2-second `setTimeout` placeholder)
      // would re-arrive on this branch — their `user_settings` row
      // had been cascade-removed but the FK on `signup`'s lookup
      // returned nothing because the cascade hadn't happened yet.
      //
      // `eagerCreateUserSettingsRow` is idempotent (it calls
      // `getOrCreateSettings`, which is `findByUserId-or-create`).
      // For a normal "existing user, fully intact settings row" the
      // method no-ops on the SELECT; for a fresh-after-cascade row it
      // INSERTs. Worst case: an extra row getter (cheap) and a write
      // (already happened in the new-user path with the same
      // call-shape). Strict-positive OnboardingGuard
      // (knowledge.md §6.8.3) now reads `hasCompletedOnboarding: true`
      // only for users that genuinely completed the wizard — orphan
      // recoveries cannot produce false-positive "already onboarded"
      // signals.
      await this.eagerCreateUserSettingsRow(
        existingUser.id,
        existingUser.email,
        'email',
      );

      const { accessToken, refreshToken } = await this.issueSession({
        id: existingUser.id,
        email: existingUser.email,
        role: existingUser.role,
      });
      await this.redisService.set(
        `refreshToken:${existingUser.id}`,
        refreshToken,
        604800,
      );

      return {
        accessToken,
        refreshToken,
        user: existingUser,
        isNewUser: false,
      };
    }

    // Brand-new account. Bypass UserService.createUser intentionally: its
    // current implementation calls userRepository.save() a second time after
    // createUser() resolved, which is a no-op at best and can mask silent
    // failures at worst. Persisting once via the repository is enough.
    let newUser: User;
    try {
      newUser = await this.userRepository.createUser({
        name: dto.name,
        surname: dto.surname,
        email: dto.email,
        password: dto.password,
        role: dto.role,
        authProvider: dto.authProvider,
        refreshToken: null,
      });
    } catch (error) {
      // Two signups of the same address can both pass `findByEmail` above; the
      // UNIQUE index on LOWER(email) makes the loser fail here instead of
      // storing a duplicate account. Same 409 as the sequential path.
      if (isUniqueViolation(error)) {
        throw new ConflictException(EMAIL_ALREADY_IN_USE);
      }
      throw error;
    }

    const { accessToken, refreshToken } = await this.issueSession({
      id: newUser.id,
      email: newUser.email,
      role: newUser.role,
    });
    await this.redisService.set(
      `refreshToken:${newUser.id}`,
      refreshToken,
      604800,
    );

    await this.eagerCreateUserSettingsRow(newUser.id, newUser.email, 'email');

    // Email/password accounts never proved the mailbox; Google sign-ins
    // already did, so a confirmation link would be noise for them.
    if (newUser.authProvider === 'email') {
      await this.sendWelcomeEmail(newUser);
    }

    this.logger.log(`🪪 New user registered: ${newUser.email}`);
    return {
      accessToken,
      refreshToken,
      user: newUser,
      isNewUser: true,
    };
  }

  /**
   * Grants the operator role to the one address in `SUPERADMIN_EMAIL`, and
   * retires whoever held it before.
   *
   * Only the social sign-in calls this: the identity provider has just proved
   * that the mailbox belongs to the person signing in. The email/password path
   * deliberately does not — signup never verified the mailbox, so a password
   * login cannot tell the operator from someone who registered the address
   * first. Password-protected operators are promoted by the boot seeder, which
   * requires `SUPERADMIN_PASSWORD`.
   *
   * The session is issued after this returns: the JWT carries the role and
   * `JwtStrategy` does not re-read it from the database.
   */
  private async ensureOperatorRole(user: User): Promise<User> {
    const configured = resolveOperatorEmail();
    if (!configured) return user;
    if (normalizeEmail(user.email) !== configured) return user;

    // An access token is a signed JWT with a seven-day life, and `RolesGuard`
    // now authorizes the backoffice from the row, not from the token. So
    // clearing the squatter's password and refresh token is no longer enough:
    // the access token it already holds would keep passing. Whenever this
    // sign-in changes the row, the session epoch is bumped at the end, which
    // invalidates every token issued before it; the session this sign-in issues
    // is stamped afterwards, in `issueSession`.
    let endedPreviousSessions = false;

    // The provider just proved this mailbox belongs to the person signing in.
    // A local password on the row is therefore a second owner — someone who
    // registered the address before it was the operator's — and it must not
    // survive the promotion. Clear it, then revoke the session it could have
    // opened, so the earlier registrant loses the backoffice they were never
    // granted.
    if (user.password) {
      try {
        await this.userRepository.clearPassword(user.id);
        endedPreviousSessions = true;
        this.logger.warn(
          `🛡️ Removed a local password from the operator account (id=${user.id})`,
        );
      } catch (error) {
        // Best effort, retried on the next sign-in. Denying this sign-in would
        // not remove the squatter's access and would lock out the owner.
        this.logger.error(
          `🛡️ Could not clear the operator's local password (id=${user.id}): ${
            (error as Error).message
          }`,
        );
      }

      try {
        await this.invalidateRefreshToken(user.id);
      } catch (error) {
        this.logger.error(
          `🛡️ Could not revoke the operator's refresh token (id=${user.id}): ${
            (error as Error).message
          }`,
        );
      }
    }

    if (user.role !== UserRole.SUPERADMIN) {
      try {
        await this.userRepository.setRole(user.id, UserRole.SUPERADMIN);
      } catch (error) {
        // Best effort: a failed role write must not turn the operator's sign-in
        // into a 401. The next sign-in (or boot) retries.
        this.logger.error(
          `🛡️ Could not promote the operator account (id=${user.id}): ${
            (error as Error).message
          }`,
        );
        return user;
      }

      user.role = UserRole.SUPERADMIN;
      endedPreviousSessions = true;
      this.logger.log(
        `🛡️ Operator account promoted to superadmin (id=${user.id})`,
      );
    }

    // Runs on every operator sign-in, not only on the promotion: a previous
    // cleanup may have failed, and the old account must not keep the role
    // until the next restart.
    await this.demotePreviousOperators(user.id);

    if (endedPreviousSessions) {
      try {
        await this.tokenEpoch.bump(user.id);
      } catch (error) {
        // Best effort, like the cleanup above: the next sign-in retries, and
        // failing this one would lock the owner out without revoking anything.
        this.logger.error(
          `🛡️ Could not end the sessions issued before the operator promotion ` +
            `(id=${user.id}): ${(error as Error).message}`,
        );
      }
    }

    return user;
  }

  /**
   * Handover: the boot seeder cannot demote for a social operator (it cannot
   * verify a Google account at boot), so the confirmation that just happened
   * is the moment to retire the previous one. Without this, a replacement
   * operator would coexist with the old account until the next restart.
   */
  private async demotePreviousOperators(keepUserId: number): Promise<void> {
    try {
      const demoted = await this.userRepository.demoteSuperAdminsExcept(
        keepUserId,
      );

      for (const id of demoted) {
        // A demoted operator's refresh token is still in Redis, and the
        // rotation path would keep renewing it. Revoke per account so one
        // Redis hiccup does not leave the rest alive.
        try {
          await this.invalidateRefreshToken(id);
        } catch (error) {
          this.logger.error(
            `🛡️ Could not revoke the refresh token of demoted operator ` +
              `id=${id}: ${(error as Error).message}`,
          );
        }
      }

      if (demoted.length > 0) {
        this.logger.warn(
          `🛡️ Demoted ${demoted.length} previous operator account(s) — ` +
            `id=${keepUserId} is the only one`,
        );
      }
    } catch (error) {
      this.logger.error(
        `🛡️ Could not demote the previous operator: ${
          (error as Error).message
        }`,
      );
    }
  }

  /** Signs the access/refresh pair with an explicit, non-interchangeable type. */
  private async issueSession(user: SessionUser): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    // Stamped at sign time; `JwtStrategy` compares it with the account's
    // current epoch, so a password change can end this token early.
    const epoch = await this.tokenEpoch.current(user.id);

    return {
      accessToken: this.jwtService.sign(
        { ...user, epoch, typ: ACCESS_TOKEN_TYPE },
        { expiresIn: '7d' },
      ),
      refreshToken: this.jwtService.sign(
        { ...user, typ: REFRESH_TOKEN_TYPE },
        { expiresIn: '7d' },
      ),
    };
  }

  async validateUser(email: string, password: string): Promise<any> {
    const user = await this.userRepository.findByEmail(email);

    // Si no hay usuario o el usuario no tiene password (login social)
    if (!user || !user.password) {
      this.logger.warn(
        `Intentando validar con password un usuario sin ella: ${email}`,
      );
      return null; // En lugar de throw, retorna null para que el controller decida
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) return null;

    return user;
  }

  async updateRefreshToken(id: number, refreshToken: string) {
    const hashedToken = await bcrypt.hash(refreshToken, BCRYPT_COST);
    await this.userRepository.updateToken(id, hashedToken);
  }

  private loginAttemptsKey(email: string): string {
    // Normalize so 'User@x.com' and 'user@x.com' share the same bucket.
    return `login:attempts:${email.trim().toLowerCase()}`;
  }

  async login(email: string, password: string) {
    try {
      const attemptsKey = this.loginAttemptsKey(email);
      const attemptsRaw = await this.redisService.get(attemptsKey);
      const attempts = attemptsRaw ? Number(attemptsRaw) : 0;

      if (attempts >= LOGIN_MAX_ATTEMPTS) {
        this.logger.warn(
          `🚫 Login bloqueado por rate-limit (${attempts}/${LOGIN_MAX_ATTEMPTS}) para ${email}`,
        );
        throw new HttpException(
          {
            message:
              '🚫 Demasiados intentos. Vuelve a intentarlo en unos minutos o usa "Olvidé mi contraseña".',
            error: 'Too Many Requests',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // 2. Buscar el usuario en la DB local primero
      const user = await this.userRepository.findByEmail(email);

      if (!user) {
        // Increment failed-attempt counter (also prevents user enumeration).
        await this.redisService.incr(attemptsKey, LOGIN_WINDOW_SECONDS);
        throw new UnauthorizedException(
          '⚠️ Usuario no encontrado en la base de datos',
        );
      }

      if (!user.password) {
        // `code` is what the login form translates; `message` is the fallback
        // for a client that does not know the code, and would otherwise show
        // Spanish text to an English reader.
        throw new UnauthorizedException({
          message:
            '⚠️ Esta cuenta entra con Google y no tiene contraseña. Usa el botón "Google" para entrar.',
          code: 'PASSWORD_NOT_SET',
        });
      }

      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        await this.redisService.incr(attemptsKey, LOGIN_WINDOW_SECONDS);
        throw new UnauthorizedException('🔒 Contraseña incorrecta');
      }

      // 4. Login exitoso: limpiamos el contador para no penalizar a usuarios
      // legítimos que tuvieron typos previos.
      await this.redisService.delete(attemptsKey);

      // 5. Deliberately NOT `ensureOperatorRole` here: a password login only
      // proves knowledge of a password, and signup never verified the mailbox,
      // so granting the role by address would hand the backoffice to whoever
      // registered that address first. Password operators are promoted by the
      // boot seeder, which requires SUPERADMIN_PASSWORD.
      const { accessToken, refreshToken } = await this.issueSession({
        id: user.id,
        email: user.email,
        role: user.role,
      });

      // 6. Guardar en Redis
      await this.redisService.set(
        `refreshToken:${user.id}`,
        refreshToken,
        604800,
      );

      return { accessToken, refreshToken, user };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      if (error instanceof HttpException) throw error;

      this.logger.error(`Error login: ${error.message}`);
      throw new UnauthorizedException('Error de autenticación');
    }
  }

  async refreshToken(id: number, refreshToken: string) {
    try {
      // Read the epoch BEFORE validating the stored credential. A password
      // change racing this call either deletes that credential (the check
      // below then fails) or bumps the epoch after this read, so the token we
      // mint carries an epoch `JwtStrategy` already rejects. Reading it after
      // the check would let a change that finished in between hand us its new
      // epoch, and the minted token would survive the change that ended it.
      const epoch = await this.tokenEpoch.current(Number(id));

      const storedToken = await this.redisService.get(`refreshToken:${id}`);
      if (!storedToken) {
        throw new UnauthorizedException('⛔ Token expired, login again.');
      }

      if (storedToken !== refreshToken) {
        throw new UnauthorizedException('⛔ Invalid refresh token');
      }

      // The caller signs the new access token, and it must not copy the role
      // out of the refresh claims: after a handover the old operator's token
      // still says `superadmin` until it expires. The row is the only truth.
      const account = await this.userRepository.findRoleById(Number(id));
      if (!account) {
        throw new UnauthorizedException('⛔ Invalid refresh token');
      }

      return { refreshed: true, role: account.role, epoch };
    } catch (error) {
      throw error;
    }
  }

  async validateOAuthUser(profile: {
    providerId: string;
    email: string;
    name: string;
    photo?: string;
  }): Promise<User> {
    // Production-hot-fix (2026-07-02): decoupled the OAuth contract
    // from the pre-onboarding settings seed. The seed used to sit
    // inside the TypeORM transaction's try/catch, after commit;
    // that placement risked masking the original commit with a
    // TypeORM "transaction is not active" error if rollback ever
    // fired on a committed runner. The seed now runs AFTER release,
    // and rollbackTransaction() and release() are both guarded so
    // a TypeORM internals throw cannot clobber the auth response.
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let isNewUser = false;
    let finalUser: User | undefined;

    try {
      // Buscar usuario existente dentro de la transacción
      const existingUser = await queryRunner.manager.findOne(User, {
        where: { email: normalizeEmail(profile.email) },
      });

      if (existingUser) {
        finalUser = existingUser;
      } else {
        // Crear nuevo usuario
        const [name, ...surnameParts] = profile.name.split(' ');
        const surname = surnameParts.join(' ') || 'Unknown';

        const newUser = queryRunner.manager.create(User, {
          name,
          surname,
          email: normalizeEmail(profile.email),
          authProvider: 'google',
          role: UserRole.USER,
          password: null,
        });

        await queryRunner.manager.save(newUser);
        isNewUser = true;
        finalUser = newUser;
      }

      // Confirmar la transacción
      await queryRunner.commitTransaction();
    } catch (error) {
      // Solo rollback si la transacción sigue activa; un rollback
      // sobre transacción ya comprometida lanza un QueryFailedError
      // de TypeORM que enmascararía el error real.
      if (queryRunner.isTransactionActive) {
        try {
          await queryRunner.rollbackTransaction();
        } catch (rollbackErr) {
          this.logger.warn(
            `🔁 rollbackTransaction failed during Google OAuth: ${
              (rollbackErr as Error).message
            }. Original error will still propagate.`,
          );
        }
      }
      this.logger.error('Google OAuth failed', error.stack);
      // Same race as `/auth/signup`: two concurrent Google logins of one address
      // both miss the lookup above and both INSERT; the UNIQUE index on
      // LOWER(email) makes the loser fail here. 409 keeps both signup paths
      // telling the client the same thing.
      if (isUniqueViolation(error)) {
        throw new ConflictException(EMAIL_ALREADY_IN_USE);
      }
      throw new UnauthorizedException('Google authentication failed');
    } finally {
      // Liberar el QueryRunner. Same defense-in-depth pattern: never
      // let TypeORM release() clobber the auth response.
      try {
        await queryRunner.release();
      } catch (releaseErr) {
        this.logger.warn(
          `🔁 QueryRunner release failed during Google OAuth: ${
            (releaseErr as Error).message
          }. Continuing.`,
        );
      }
    }

    // Eager-create pre-onboarding settings row OUTSIDE the transaction
    // lifecycle. eagerCreateUserSettingsRow has its own internal
    // try/catch so a DI hiccup on the APK side can never break sign-in.
    if (isNewUser && finalUser) {
      await this.eagerCreateUserSettingsRow(
        finalUser.id,
        finalUser.email,
        'google',
      );
    }

    return finalUser!;
  }

  async oauthLogin(profile: any) {
    if (!profile?.email) {
      throw new UnauthorizedException('Google profile incomplete');
    }

    // Delegar toda la lógica a validateOAuthUser
    const userEntity = await this.ensureOperatorRole(
      await this.validateOAuthUser(profile),
    );

    const { accessToken, refreshToken } = await this.issueSession({
      id: userEntity.id,
      email: userEntity.email,
      role: userEntity.role,
    });

    await this.redisService.set(
      `refreshToken:${userEntity.id}`,
      refreshToken,
      604800, // 7 días
    );

    this.logger.log(`👤 User ${userEntity.email} logged in successfully`);

    return { accessToken, refreshToken, userEntity };
  }

  /**
   * Eager-create the user_settings row with `hasCompletedOnboarding=false`
   * during signup (email or Google OAuth). The old design relied on a
   * lazy path — the row was created on the first GET /user-settings
   * call — but that left a window where `protected-route.tsx` evaluated
   * `settings?.hasCompletedOnboarding === false` against `settings ===
   * undefined`, slipping a fresh user past the gate onto
   * `/app/dashboard` with hardcoded defaults instead of the wizard.
   *
   * Best-effort: a transient failure here only delays the row creation
   * by one /user-settings round-trip (the lazy path retries). It must
   * NEVER break the auth response — login is the contract, onboarding
   * is a follow-up that can be deferred. The `'pre-onboarding'` log
   * wording is intentional: we just created the row in the
   * wizard-pending state, we did not finish onboarding the user.
   *
   * @param userId newly-created user id (NOT the JWT subject)
   * @param email logging-only; helps grep for "Initialized" per source
   * @param source 'email' | 'google' — tag distinguishing the two paths
   * so a grep can correlate to the calling signup flow.
   */
  private async eagerCreateUserSettingsRow(
    userId: number,
    email: string,
    source: 'email' | 'google',
  ): Promise<void> {
    try {
      await this.userSettingsService.getOrCreateSettings(userId);
      this.logger.log(
        `⚙️ Initialized pre-onboarding user_settings row for ${source} user ${email}`,
      );
    } catch (settingsErr) {
      this.logger.warn(
        `⚠️ Could not eagerly create user_settings for ${source} user ${email}: ${
          (settingsErr as Error).message
        }. Lazy fallback will still work on first GET /user-settings.`,
      );
    }
  }

  /**
   * Deletes the refresh token from Redis so it cannot be reused.
   * Called on logout to ensure a stale cookie cannot silently re-auth
   * the user (particularly important in Capacitor WebViews where cookie
   * clearing may not propagate immediately).
   */
  async invalidateRefreshToken(userId: number): Promise<void> {
    await this.redisService.delete(`refreshToken:${userId}`);
    this.logger.log(`🗑️ Refresh token invalidated for user ${userId}`);
  }

  async addTokenToBlacklist(token: string) {
    const userData = this.jwtService.decode(token);
    if (!userData) throw new Error('Invalid token');

    // Store the token in Redis with its remaining TTL; an already-expired
    // token cannot be accepted by JwtStrategy and Redis rejects ttl <= 0.
    const tokenExpiration = userData['exp'];
    if (typeof tokenExpiration !== 'number') return;
    const ttl = tokenExpiration - Math.floor(Date.now() / 1000);
    if (ttl <= 0) return;

    await this.redisService.set(
      blacklistKeyForToken(token),
      'blacklisted',
      ttl,
    );
  }

  /**
   * Best-effort welcome email for a fresh email/password account.
   *
   * The user row and the session are already committed, so a mail failure
   * must never surface to the caller: it is logged and the account stays
   * usable. The link origin is never null (`linkOrigin` falls back to the
   * canonical site), so a misconfigured `FRONTEND_URL` delays no mail.
   */
  private async sendWelcomeEmail(user: User): Promise<void> {
    const origin = this.linkOrigin(user.email);

    try {
      const token = this.jwtService.sign(
        { sub: user.id, email: user.email, typ: EMAIL_VERIFY_TOKEN_TYPE },
        { expiresIn: EMAIL_VERIFY_TOKEN_TTL },
      );
      const verifyUrl = `${origin}/auth/verify-email?token=${encodeURIComponent(
        token,
      )}`;

      await this.mailer.sendTransactional(user.email, 'welcome', {
        name: user.name,
        verifyUrl,
      });
      this.logger.log(`📨 Welcome email sent to ${user.email}`);
    } catch (error) {
      this.logger.error(
        `🚨 Welcome email failed for ${user.email}: ${
          (error as Error).message
        }. Signup continues.`,
      );
    }
  }

  /**
   * Origin every emailed link points at: password reset and mailbox
   * confirmation.
   *
   * `FRONTEND_URL` stays the CORS/session list, and its first entry is what a
   * fresh deployment uses. A legacy host there (the Firebase Hosting accounts
   * from before the My Kinyuu domain) must never reach a user's inbox: the
   * mail would send them to the old address. Those, and a missing or
   * malformed value, fall back to the canonical site origin.
   */
  private linkOrigin(email: string): string {
    const raw = this.configService.get<string>('FRONTEND_URL');
    const first = raw?.split(',')[0].trim().replace(/\/+$/, '') ?? '';
    const usable = /^https?:\/\//.test(first);
    const legacy = LEGACY_PUBLIC_SITE_URLS.some(
      (url) => url === first.toLowerCase(),
    );
    if (!usable || legacy) {
      this.logger.warn(
        `🔗 Email link for ${email} uses the canonical site origin ` +
          `(${usable ? `FRONTEND_URL points at legacy host ${first}` : 'FRONTEND_URL missing or malformed'})`,
      );
      return DEFAULT_PUBLIC_SITE_URL;
    }
    return first;
  }

  /**
   * Confirms the mailbox from the welcome email link.
   *
   * Idempotent: a second click inside the 24 h window re-confirms an account
   * that is already confirmed. Expired, tampered and wrong-purpose tokens all
   * answer the same 400 so the endpoint is not an account oracle.
   */
  async verifyEmail(token: string) {
    let payload: { sub?: number; email?: string; typ?: string };
    try {
      payload = this.jwtService.verify(token);
    } catch {
      throw new BadRequestException(INVALID_VERIFICATION_LINK);
    }

    if (
      payload.typ !== EMAIL_VERIFY_TOKEN_TYPE ||
      typeof payload.sub !== 'number'
    ) {
      throw new BadRequestException(INVALID_VERIFICATION_LINK);
    }

    const user = await this.userRepository.findById(payload.sub);
    if (!user) {
      throw new NotFoundException('⚠️ User not found');
    }

    if (!user.emailVerifiedAt) {
      await this.userRepository.markEmailVerified(user.id);
      this.logger.log(`✅ Email verified for ${user.email}`);
    }

    return { message: '✅ Email verified', email: user.email };
  }

  async requestPasswordReset(dto: ForgotPasswordDto) {
    const jitter =
      RESET_TIMING_JITTER_MS_LO +
      Math.floor(
        Math.random() * (RESET_TIMING_JITTER_MS_HI - RESET_TIMING_JITTER_MS_LO),
      );
    await sleep(jitter);

    const user = await this.userRepository.findByEmail(dto.email);

    // A Google account that set a password has a recoverable credential too,
    // so the provider label does not decide this: the password does.
    if (!user || !user.password) {
      this.logger.warn(
        `🔍 Password reset requested for un-resettable account: ${dto.email} ` +
          `(reason: ${user ? 'no-password' : 'unknown'})`,
      );
      return {
        message: '📨 Recovery link sent to your email',
      };
    }

    const primaryFrontendUrl = this.linkOrigin(dto.email);

    const token = randomBytes(32).toString('hex');
    await this.passwordResetRepository.saveToken(user.email, token);

    const resetUrl = `${primaryFrontendUrl}/auth/reset-password?token=${token}`;

    await this.mailer.sendPasswordReset(user.email, resetUrl);

    // El enlace lleva el token en claro: fuera de desarrollo no puede quedar
    // en los logs, donde lo leería cualquiera con acceso a ellos y seguiría
    // siendo una credencial válida durante una hora. En local se registra para
    // poder copiarlo sin abrir el buzón; en el resto de entornos basta el id
    // de Resend que ya imprime el mailer para rastrear el envío.
    if (this.configService.get<string>('NODE_ENV') === 'development') {
      this.logger.log(`🔗 Password reset URL for ${user.email}: ${resetUrl}`);
    }

    return {
      message: '📨 Recovery link sent to your email',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const resetToken = await this.passwordResetRepository.findToken(dto.token);
    if (!resetToken) {
      throw new BadRequestException('🛑 Invalid token');
    }

    // Token TTL defence: the previous implementation accepted any token
    // forever, which is bad if the URL ever leaks (logs, screenshots,
    // email-forwarding). The token table stores createdAt via
    // @CreateDateColumn; reject anything older than RESET_TOKEN_TTL_MS.
    const tokenAgeMs = Date.now() - new Date(resetToken.createdAt).getTime();
    if (Number.isNaN(tokenAgeMs) || tokenAgeMs > RESET_TOKEN_TTL_MS) {
      // Best-effort cleanup so the row doesn't dangle for a year.
      try {
        await this.passwordResetRepository.deleteToken(resetToken.id);
      } catch (cleanupErr) {
        this.logger.warn(
          `Could not delete expired reset token ${resetToken.id}: ${
            (cleanupErr as Error).message
          }`,
        );
      }
      throw new BadRequestException('🛑 Reset token expired');
    }

    // El token se consume ANTES de tocar la contraseña, y `deleteToken`
    // informa de si esta llamada lo borró. Así el enlace es de un solo uso
    // también en concurrencia: dos pestañas (o alguien reenviando la URL)
    // pueden pasar las dos por `findToken`, pero solo una recibe
    // `affected === 1`; la otra se queda en el mismo 400 que un token
    // inválido. Consumirlo primero implica que un fallo posterior obliga a
    // pedir un enlace nuevo, que es el lado seguro del intercambio.
    const consumed = await this.passwordResetRepository.deleteToken(
      resetToken.id,
    );
    if (!consumed) {
      throw new BadRequestException('🛑 Invalid token');
    }

    const user = await this.userRepository.findByEmail(resetToken.email);
    if (!user) {
      throw new NotFoundException('⚠️ User not found');
    }

    // `updateUser` hashes a supplied plaintext password itself (it writes a
    // targeted UPDATE, which bypasses the entity hooks). Forward the
    // plaintext; it is never stored as-is.
    await this.userRepository.updateUser(user.id, {
      password: dto.newPassword,
    });

    // A reset is the flow you reach for when the account may be compromised.
    // The stored refresh token lives in Redis, so changing the row does not
    // touch it: revoke it here too, or a stolen session keeps minting access
    // tokens for up to seven days after the victim "recovered" the account.
    await this.invalidateRefreshToken(user.id);

    // The reset also has to end the access tokens already out there: a stolen
    // seven-day JWT would otherwise outlive the recovery.
    await this.tokenEpoch.bump(user.id);

    this.logger.log(`🔑 Password reset successfully for user ${user.email}`);
    return { message: '🔑 Password reset successfully' };
  }
}
