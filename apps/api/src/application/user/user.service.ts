import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { RedisService } from '@infrastructure/config/redis.service';
import { TokenEpochService } from '@application/auth/token-epoch.service';
import { UserDto } from './dto/user.dto';
import { CreateUserDto } from '@application/user/dto/create.dto';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { LoggingService } from '@infrastructure/log/logger.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import { MediaService } from '@application/superadmin/media.service';
import { ResendMailerService } from '@infrastructure/mail/resend-mailer.service';

/**
 * Per-user brute-force limit for the current-password check.
 *
 * Changing the password already requires a valid access token, so the caller
 * may be a thief holding one. The global throttle keys on `X-Device-Id`, which
 * the client chooses; this bucket keys on the account, which they cannot.
 */
const PASSWORD_CHANGE_MAX_ATTEMPTS = 5;
const PASSWORD_CHANGE_WINDOW_SECONDS = 15 * 60;

@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepositoryImpl,
    private readonly logger: LoggingService,
    private readonly userSettingsService: UserSettingsService,
    private readonly redisService: RedisService,
    private readonly tokenEpoch: TokenEpochService,
    private readonly media: MediaService,
    private readonly mailer: ResendMailerService,
  ) {}

  async getById(id: number) {
    return this.userRepository.findById(id);
  }

  /**
   * Confirms the account still exists. A failed query is raised rather than
   * answered `false`, so callers can tell a deleted account from a database
   * they could not read.
   */
  async existsById(id: number): Promise<boolean> {
    return this.userRepository.existsById(id);
  }

  /**
   * Explicit permission for Finny to share context with the AI provider.
   * A missing settings row is created with the documented defaults (consent
   * off), so an account that never opened the privacy tab is never treated
   * as having agreed.
   */
  async getAiConsent(
    userId: number,
  ): Promise<{ granted: boolean; at: Date | null }> {
    const settings = await this.userSettingsService.getOrCreateSettings(userId);
    return {
      granted: settings.aiConsent === true,
      at: settings.aiConsentAt ?? null,
    };
  }

  /** Stores a grant or withdrawal and returns the updated settings. */
  async setAiConsent(userId: number, granted: boolean) {
    return this.userSettingsService.setAiConsent(userId, granted);
  }

  async register(
    name: string,
    surname: string,
    email: string,
    password: string,
    rol: string,
    authProvider: 'email' | 'google',
  ) {
    const existingUser = await this.userRepository.findByEmail(email);
    if (existingUser) {
      throw new UnprocessableEntityException('User already exists');
    }

    this.logger.log(`User ${email} registered successfully`);
    return this.userRepository.createUser({
      name,
      surname,
      email,
      password,
      role: rol,
      authProvider,
      refreshToken: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  async getUserByEmail(email: string) {
    return this.userRepository.findByEmail(email);
  }

  async createUser(userDto: CreateUserDto): Promise<UserDto> {
    const user = await this.userRepository.createUser({
      name: userDto.name,
      surname: userDto.surname,
      email: userDto.email,
      password: userDto.password,
      // Signup only ever creates regular accounts; the DTO narrows the field
      // to `user`, and this default covers callers that omit it.
      role: userDto.role ?? 'user',
      authProvider: userDto.authProvider,
      refreshToken: null,
      createdAt: userDto.createdAt,
      updatedAt: userDto.updatedAt,
    });

    if (!user) {
      throw new UnprocessableEntityException('User already exists');
    }

    // Create the user object to save in the database.
    // isPremium now defaults to `true` at the DB column level (see migration
    // IspremiumDefaultTrue). We use a defensive fallback because the in-memory
    // User entity has not yet been rehydrated right after .save().
    const userDtoResult: UserDto = {
      id: user.id,
      name: user.name,
      surname: user.surname,
      email: user.email,
      password: user.password,
      role: user.role,
      refreshToken: user.refreshToken,
      authProvider: user.authProvider,
      isPremium: user.isPremium ?? true,
    };

    this.logger.log(`User ${userDto.email} created successfully`);

    try {
      await this.userSettingsService.getOrCreateSettings(userDtoResult.id);
      this.logger.log(
        `⚙️ Initialized pre-onboarding user_settings row for admin-created user ${userDto.email}`,
      );
    } catch (settingsErr) {
      this.logger.warn(
        `⚠️ Could not eagerly create user_settings for admin-created user ${
          userDto.email
        }: ${
          (settingsErr as Error).message
        }. Lazy fallback will still work on first GET /user-settings.`,
      );
    }

    return this.userRepository.save(userDtoResult);
  }

  /**
   * Stores a profile photo and points the account at it.
   *
   * The image arrives as a base64 data URL (the same shape the backoffice
   * upload uses) and goes through `MediaService`, which validates the magic
   * bytes and the 5 MB ceiling before writing a random file name. The account
   * only ever stores that generated path: no caller-chosen URL, so the column
   * cannot be pointed at a third-party tracker or an internal address.
   */
  async setAvatar(userId: number, dataUrl: string) {
    const { url } = this.media.saveImage(dataUrl);
    return this.userRepository.updateUser(userId, { imageUrl: url });
  }

  async updateUser(id: string, updateUserDto: Partial<UserDto>) {
    if (updateUserDto.password === '') {
      throw new BadRequestException(
        '🛑 Password cannot be empty. Use the "forgot password" flow to remove password login.',
      );
    }

    const updated = await this.userRepository.updateUser(
      Number(id),
      updateUserDto,
    );

    this.logger.log(`User ${updated.email} updated successfully`);
    return updated;
  }

  /**
   * Changes the password of a password account after re-authentication.
   *
   * Replaces the old path, where the security form posted `password` to the
   * profile endpoint: that endpoint now drops credentials, so the write has to
   * happen here, with the current password verified and the new one hashed.
   */
  private passwordChangeAttemptsKey(userId: number): string {
    return `passwordChange:attempts:${userId}`;
  }

  async changePassword(
    userId: number,
    currentPassword: string | undefined,
    newPassword: string,
  ): Promise<{ message: string; reauthRequired: boolean }> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('⚠️ User not found');
    }

    // A Google account is created without a password, so there is none to
    // re-authenticate with — the session itself is the proof, because it was
    // opened through Google. The first password is set without the current
    // one, and the account then accepts both ways of signing in.
    const isFirstPassword = !user.password;

    if (!isFirstPassword) {
      const attemptsKey = this.passwordChangeAttemptsKey(userId);
      const attemptsRaw = await this.redisService.get(attemptsKey);
      const attempts = attemptsRaw ? Number(attemptsRaw) : 0;

      if (attempts >= PASSWORD_CHANGE_MAX_ATTEMPTS) {
        this.logger.warn(
          `🚫 Cambio de contraseña bloqueado por rate-limit ` +
            `(${attempts}/${PASSWORD_CHANGE_MAX_ATTEMPTS}) para id=${userId}`,
        );
        throw new HttpException(
          {
            message:
              '🚫 Demasiados intentos con la contraseña actual. Vuelve a intentarlo en unos minutos.',
            error: 'Too Many Requests',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const matches =
        !!currentPassword &&
        (await bcrypt.compare(currentPassword, user.password));
      if (!matches) {
        await this.redisService.incr(
          attemptsKey,
          PASSWORD_CHANGE_WINDOW_SECONDS,
        );

        // 400, not 401: the SPA's response interceptor treats every non-auth
        // 401 as "session expired" — it tries to refresh and then ends the
        // session. A rejected current password is a validation error, not a
        // dead token.
        throw new BadRequestException('🔒 Current password is incorrect');
      }
    }

    await this.userRepository.updateUser(userId, { password: newPassword });

    if (isFirstPassword) {
      // No session was protected by a password, so none has to be revoked: the
      // account owner keeps the session they set the password from.
      this.logger.log(`🔑 First password set for user id=${userId}`);
      await this.sendPasswordCreatedNotice(user.email);
      return {
        message: '🔑 Password created successfully',
        reauthRequired: false,
      };
    }

    // Revoke the stored refresh token: every other device's session is bound
    // to it, so they have to sign in with the new password.
    await this.redisService.delete(`refreshToken:${userId}`);

    // And end the access tokens already issued, this device's included: a
    // JWT stays valid until it expires, so the epoch is what actually evicts
    // whoever was holding the old password.
    await this.tokenEpoch.bump(userId);

    // A correct current password clears the bucket, so a legitimate user who
    // mistyped a few times is not left near the limit.
    await this.redisService.delete(this.passwordChangeAttemptsKey(userId));

    this.logger.log(`🔑 Password changed for user id=${userId}`);
    return { message: '🔑 Password updated successfully', reauthRequired: true };
  }

  /**
   * Tells the owner that a password was added to a Google-only account.
   *
   * The first password needs no current credential, so a stolen session could
   * add one silently and keep a way in that outlives the token. The notice
   * makes that change visible. It never fails the request: the password is
   * already saved, and a mail hiccup must not report the change as failed.
   */
  private async sendPasswordCreatedNotice(email: string): Promise<void> {
    try {
      await this.mailer.sendPasswordCreatedNotice(email);
    } catch (error) {
      this.logger.warn(
        `⚠️ Could not send the password-created notice to ${email}: ${
          (error as Error).message
        }`,
      );
    }
  }

  async deleteUser(id: number) {
    const user = await this.userRepository.findById(id);
    if (!user) {
      return { message: 'User not found or already deleted' };
    }
    return this.userRepository.deleteUser(id);
  }
}
