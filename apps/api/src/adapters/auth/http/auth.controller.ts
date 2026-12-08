import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Req,
  Res,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from '@application/auth/auth.service';
import { JwtService } from '@nestjs/jwt';
import { UserService } from '@application/user/user.service';
import { CreateUserDto } from '@application/user/dto/create.dto';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import { SkipThrottle, Throttle, hours } from '@nestjs/throttler';
import { LoggingService } from '@infrastructure/log/logger.service';
import { ForgotPasswordDto } from '../../../application/auth/dto/forgot-password.dto';
import { ResetPasswordDto } from '../../../application/auth/dto/reset-password.dto';
import { VerifyEmailDto } from '../../../application/auth/dto/verify-email.dto';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { LoginDto } from '@application/auth/dto/login.dto';
import { CookieService } from '@infrastructure/config/cookie.service';
import { DEFAULT_PUBLIC_SITE_URL } from '../../../config/brand';
import { AuthGuard } from '@nestjs/passport';
import { User } from '@domain/user/user.entity';
import { toPublicUser } from '@application/user/public-user';
import {
  bearerAccessTokenExtractor,
  cookieAccessTokenExtractor,
} from '@infrastructure/config/strategy/jwt.strategy';

/** 7 días en milisegundos — coincide con el JWT expiry del refreshToken. */
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly logger: LoggingService,
    private readonly cookieService: CookieService,
    private readonly configService: ConfigService,
  ) {}

  @Get('google')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Iniciar OAuth con Google (redirect)' })
  async googleAuth() {
    // AuthGuard('google') handles the redirect to Google's OAuth page.
    // This endpoint never reaches the handler body — the guard sends a 302.
  }

  @Get('google-callback')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Callback de Google OAuth' })
  async googleCallback(@Req() req, @Res() res: Response) {
    try {
      const user = req.user as User;

      const { accessToken, refreshToken } = await this.authService.oauthLogin({
        email: user.email,
        name: user.name || user.email,
      });

      this.cookieService.setCookie(res, 'accessToken', accessToken);
      this.cookieService.setCookie(res, 'refreshToken', refreshToken, {
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });

      this.logger.log(`🔓 Google OAuth exitoso para: ${user.email}`);

      // Redirect to custom scheme for Capacitor app.
      // Tokens are passed in the URL so the Capacitor WebView can set them
      // as cookies (the httpOnly cookies set here belong to the Chrome
      // Custom Tab's cookie jar, not the WebView).
      //
      // Instead of raw HTTP 302 (which Chrome Custom Tabs may not forward
      // to the intent filter reliably), return a minimal HTML page that
      // uses JavaScript to trigger the custom-scheme redirect.  The
      // client-side `window.location.replace()` reliably triggers Android's
      // intent resolution for the `bgg://` scheme, which hands off to the
      // Capacitor app through the intent filter in AndroidManifest.xml.
      const redirectUrl = `bgg://auth/success?accessToken=${encodeURIComponent(
        accessToken,
      )}&refreshToken=${encodeURIComponent(refreshToken)}`;
      return res.status(200).type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Redirecting to My Kinyuu…</title>
<meta http-equiv="refresh" content="0;url=${redirectUrl
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')}">
<style>
  body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
  p { font-size: 1.1rem; opacity: 0.8; }
</style>
</head>
<body>
<p>Redirecting back to My Kinyuu…</p>
<script>window.location.replace('${redirectUrl}');</script>
</body>
</html>`);
    } catch (error) {
      this.logger.error(`🚨 Falló el OAuth de Google: ${error.message}`);
      const fallbackUrl =
        this.configService.get<string>('NODE_ENV') === 'production'
          ? DEFAULT_PUBLIC_SITE_URL
          : 'http://localhost:5173';
      const frontendUrl =
        this.configService.get<string>('FRONTEND_URL')?.split(',')[0]?.trim() ||
        fallbackUrl;

      // This handler is a browser navigation (Chrome Custom Tab), so a JSON
      // 409 body would be useless to the client. The conflict of a concurrent
      // Google signup — UNIQUE index on LOWER(email), see
      // `AuthService.validateOAuthUser` — is forwarded as a distinguishable
      // error code instead, so the login screen can point at email/password.
      //
      // 302 and NOT 301: a permanent redirect is cached by the browser and
      // would replay this failure on every later attempt, even after the
      // cause is gone.
      const errorCode =
        error instanceof HttpException &&
        error.getStatus() === HttpStatus.CONFLICT
          ? 'email_in_use'
          : 'google_auth_failed';

      return res.redirect(302, `${frontendUrl}/auth/login?error=${errorCode}`);
    }
  }

  @Post('firebase-login')
  @ApiOperation({ summary: 'Autenticar con Firebase' })
  @ApiResponse({
    status: 200,
    description:
      'ID token de Firebase verificado, cookies JWT seteadas y payload ' +
      'del usuario en el cuerpo. Esquema sim\u00e9trico con /auth/login y ' +
      '/auth/signup para que los consumidores no tengan que branching ' +
      'per-endpoint.',
    schema: {
      example: {
        accessToken: 'jwt-access-token',
        refreshToken: 'jwt-refresh-token',
        message: '\ud83d\udd13 Login successful',
        user: {
          id: 1,
          name: 'Sergio',
          surname: 'Campbell',
          email: 'sergio@example.com',
          authProvider: 'google',
          role: 'user',
          isPremium: false,
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'ID token de Firebase inv\u00e1lido o expirado.',
  })
  // Surface the global ThrottlerModule bucket (4 rps) AND any future
  // route-level @Throttle override via Swagger -- without this 429,
  // consumers have to infer rate-limit behaviour from set-cookie headers.
  @ApiResponse({
    status: 429,
    description: 'Demasiados intentos, intenta en unos minutos',
  })
  async firebaseLogin(
    @Body() body: { idToken: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const decodedToken = await admin.auth().verifyIdToken(body.idToken);

      const firebaseUser = {
        email:
          decodedToken.email || decodedToken.firebase?.identities?.email?.[0],
        name: decodedToken.name || 'Username no proporcionado',
      };

      const { accessToken, refreshToken, userEntity } =
        await this.authService.oauthLogin(firebaseUser);

      this.cookieService.setCookie(res, 'accessToken', accessToken);
      this.cookieService.setCookie(res, 'refreshToken', refreshToken, {
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });

      this.logger.log(
        `🔓 Login con Firebase exitoso para: ${firebaseUser.email}`,
      );

      return {
        message: '🔓 Login successful',
        // Symmetric with /auth/login ({ user, message }) and
        // /auth/signup ({ user, ... }) — kept the source-of-truth on the
        // server. The previous `userEntity` field forced a per-consumer
        // destructure in apps/webClient/src/adapters/http/auth.repository
        // .ts; with the unified contract, callers can read `data.user`
        // identically regardless of which endpoint issued the tokens.
        //
        // v1.3.0 — also surface accessToken + refreshToken in the body
        // so non-cookie clients (e.g. Capacitor Android WebView where
        // Android System WebView blocks third-party cookies) can
        // persist them client-side. The Set-Cookie path remains for
        // same-site browsers; both channels are emitted on every
        // successful auth response. See rpi/mobile-cookies-persistence/.
        accessToken,
        refreshToken,
        // QA-0.2 — never echo the raw entity: it carries the bcrypt
        // `password` hash and the hashed `refreshToken`.
        user: toPublicUser(userEntity),
      };
    } catch (error) {
      this.logger.error(`🚨 Falló el login con Firebase: ${error.message}`);
      // This is the path the web Google button uses (Firebase ID token), and
      // it hits the same UNIQUE-index race as `/auth/signup`: flattening that
      // 409 into "Token inválido" told the user their credential was bad when
      // the real cause was the email. Any deliberate HttpException keeps its
      // status; only unexpected failures become a 401.
      if (error instanceof HttpException) throw error;
      throw new UnauthorizedException('Token inválido');
    }
  }

  @Post('signup')
  @ApiOperation({ summary: 'Registrar un nuevo usuario' })
  @ApiResponse({
    status: 201,
    description: 'Usuario registrado y autenticado exitosamente',
    schema: {
      example: {
        accessToken: 'jwt-access-token',
        refreshToken: 'jwt-refresh-token',
        user: {
          id: 1,
          name: 'Sergio',
          email: 'sergio@example.com',
          role: 'user',
        },
        isNewUser: true,
        message: '🪪 Successfully signed up and logged in',
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Solicitud inválida' })
  @ApiResponse({
    status: 409,
    description:
      'El correo ya está registrado. Si coincide con tu contraseña, se inicia sesión (idempotente); si no, devuelve conflicto.',
  })
  // Documents the global ThrottlerModule 4-rps limit on the signup
  // path. There is no AuthService-level rate limit on signup (the
  // existing per-email bucket is login-only), but the global nest
  // throttle still triggers 429 under repeated automated signups from
  // a single IP — Swagger should reflect that.
  @ApiResponse({
    status: 429,
    description: 'Demasiados intentos, intenta en unos minutos',
  })
  async signup(
    @Body() signupDTO: CreateUserDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken, user, isNewUser } =
      await this.authService.signup({
        name: signupDTO.name,
        surname: signupDTO.surname,
        email: signupDTO.email,
        password: signupDTO.password,
        authProvider: signupDTO.authProvider ?? 'email',
        role: signupDTO.role ?? 'user',
      });

    this.cookieService.setCookie(res, 'accessToken', accessToken);
    this.cookieService.setCookie(res, 'refreshToken', refreshToken, {
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    if (isNewUser) {
      this.logger.log(`🪪 Registering new user: ${signupDTO.email}`);
    }

    return {
      accessToken,
      refreshToken,
      user: toPublicUser(user),
      isNewUser,
      message: isNewUser
        ? '🪪 Successfully signed up and logged in'
        : '🔓 Login successful (existing account)',
    };
  }

  @Post('verify-email')
  @ApiOperation({
    summary: 'Confirmar el correo desde el enlace del email de bienvenida',
  })
  @ApiResponse({
    status: 201,
    description: 'Correo confirmado (idempotente dentro de las 24 h)',
  })
  @ApiResponse({
    status: 400,
    description: 'Enlace inválido o expirado',
  })
  async verifyEmail(@Body() verifyEmailDto: VerifyEmailDto) {
    return this.authService.verifyEmail(verifyEmailDto.token);
  }

  /**
   * Session probe consumed by `useRestoreSession` on every app boot.
   *
   * Declared BEFORE `@Get(':email')` on purpose: Nest/Express register
   * routes in declaration order, so the catch-all `:email` param used to
   * match `GET /auth/verify` first and answer the probe with a 200 +
   * `null` body instead of running `JwtAuthGuard`. Every boot then read
   * "login succeeded" from a public endpoint — the session seemed valid
   * while the token was not.
   */
  @Get('verify')
  @UseGuards(JwtAuthGuard)
  async getCurrentUser(@Req() req) {
    // `JwtStrategy.validate` exposes only `{ userId, email, role }` —
    // no password hash, no refresh token.
    return {
      isValid: true,
      user: req.user,
    };
  }

  /**
   * Profile lookup by email. Was public (no guard, raw entity): anyone
   * could enumerate accounts and read the bcrypt hash + hashed refresh
   * token. Now authenticated, self-only (admins may read any), and
   * projected through `toPublicUser`.
   */
  @Get(':email')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Obtener información de un usuario por correo electrónico',
  })
  @ApiResponse({
    status: 200,
    description: 'Información del usuario obtenida exitosamente',
    schema: {
      example: {
        id: 1,
        name: 'John',
        surname: 'Doe',
        email: 'john.doe@example.com',
        role: 'user',
        isPremium: true,
      },
    },
  })
  @ApiResponse({ status: 401, description: 'No autenticado' })
  @ApiResponse({
    status: 403,
    description: 'Solo el propio usuario (o un admin) puede consultarlo',
  })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado' })
  async findOne(@Param('email') email: string, @Req() req) {
    if (req.user?.email !== email && req.user?.role !== 'admin') {
      this.logger.warn(
        `Auth lookup blocked: ${req.user?.email} tried to read ${email}`,
      );
      throw new ForbiddenException('⛔ You can only read your own profile');
    }

    const user = await this.authService.findOne(email);
    if (!user) {
      throw new NotFoundException('⚠️ User not found');
    }

    return toPublicUser(user);
  }

  @Post('login')
  @ApiOperation({ summary: 'Autenticar un usuario' })
  @ApiBody({
    type: LoginDto,
    description: 'Credenciales de inicio de sesión',
    examples: {
      valid: {
        summary: 'Credenciales válidas',
        value: {
          email: 'john.doe@example.com',
          password: 'password123',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description:
      'Usuario autenticado exitosamente, cookies JWT seteadas y payload ' +
      'del usuario en el cuerpo. Esquema sim\u00e9trico con /auth/firebase-login ' +
      'y /auth/signup para que los consumidores no tengan que branching ' +
      'per-endpoint.',
    schema: {
      example: {
        accessToken: 'jwt-access-token',
        refreshToken: 'jwt-refresh-token',
        message: '\ud83d\udd13 Login successful',
        user: {
          id: 1,
          name: 'John',
          surname: 'Doe',
          email: 'john.doe@example.com',
          authProvider: 'email',
          role: 'user',
          isPremium: false,
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Credenciales inv\u00e1lidas' })
  // Documents BOTH the LOGIN_MAX_ATTEMPTS brute-force bucket in
  // AuthService.login (HttpStatus.TOO_MANY_REQUESTS) AND the global
  // 4-rps ThrottlerModule limit. Without this, Swagger hides the
  // 429 path that the API actually emits when an account is
  // hammered past 5 attempts in 15 minutes.
  @ApiResponse({
    status: 429,
    description: 'Demasiados intentos, intenta en unos minutos',
  })
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body.email, body.password);

    this.cookieService.setCookie(res, 'accessToken', result.accessToken);
    this.cookieService.setCookie(res, 'refreshToken', result.refreshToken, {
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    return {
      // v1.3.0 — surface tokens in body so non-cookie clients can persist
      // them client-side (Capacitor Android WebView bug). Cookies also
      // set above for same-site browsers. See rpi/mobile-cookies-persistence/.
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: toPublicUser(result.user),
      message: '🔓 Login successful',
    };
  }

  @SkipThrottle()
  @Post('logout')
  async logout(@Req() req, @Res({ passthrough: true }) res: Response) {
    const tokens = Array.from(
      new Set(
        [
          cookieAccessTokenExtractor(req),
          bearerAccessTokenExtractor(req),
        ].filter((t): t is string => typeof t === 'string' && t.length > 0),
      ),
    );

    for (const token of tokens) {
      let verified: Record<string, unknown>;
      try {
        // Verify signature before trusting claims or touching Redis (CWE-347).
        verified = this.jwtService.verify(token, { ignoreExpiration: true });
      } catch {
        continue;
      }

      if (verified?.['typ'] !== undefined && verified['typ'] !== 'access') {
        continue;
      }

      try {
        await this.authService.addTokenToBlacklist(token);
      } catch (error) {
        this.logger.error(
          `Error al añadir token a la blacklist: ${error.message}`,
        );
      }

      // Also invalidate the refresh token in Redis so a stale cookie
      // (e.g. in a Capacitor WebView where cookie clearing may not
      // propagate immediately) cannot be used to silently re-auth.
      try {
        const userId = verified['id'] ?? verified['sub'];
        if (userId) {
          await this.authService.invalidateRefreshToken(Number(userId));
        }
      } catch (error) {
        this.logger.warn(
          `Could not invalidate refresh token during logout: ${error.message}`,
        );
      }
    }

    this.cookieService.clearCookie(res, 'accessToken');
    this.cookieService.clearCookie(res, 'refreshToken');

    return {
      success: true,
      message: '👋 Successfully logged out',
    };
  }

  /**
   * Per-IP rate cap for the password-reset flow.
   *
   * Why a per-route override and not a second configured throttler in
   * `ThrottlerModule.forRoot()`: each entry in that array applies
   * APP_GUARD-wide, so adding a "forgot-password" named throttler there
   * would silently subject every endpoint to the same hour-scale cap.
   * The `default` override on this route replaces ONLY the global
   * 4-rps rule for `/auth/forgot-password`, with a stricter bucket
   * aimed at the Resend free-tier daily-cap threat (an attacker
   * hammering this endpoint to drain ~100 sends/day from
   * `onboarding@resend.dev`).
   *
   * Limit: 5 successes per IP per hour. Allows a few legitimate
   * retries (typo, refresh, recovering client's "resend" button
   * jitter) while forcing an attacker to rotate through 20+ IPs to
   * exhaust the daily delivery cap.
   *
   * The ResendMailerService counters still increment per send, so
   * ops sees real Resend API cost pressure independent of this
   * IP-side cap.
   *
   * Note: the route-level override REPLACES the global 4/10s for this
   * path. That is the user-visible intent of "separate from the
   * global limiter".
   */
  @Throttle({ default: { limit: 5, ttl: hours(1) } })
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto);
  }

  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('refresh')
  @ApiOperation({
    summary:
      'Rotar el accessToken a partir del refreshToken en cookie (o body)',
  })
  @ApiResponse({
    status: 200,
    description:
      'Nuevo accessToken rotado (v1.3.0 — tambi\u00e9n expuesto en el body para ' +
      'clientes sin cookies, e.g. Capacitor Android WebView). cookies ' +
      'HttpOnly; Secure; SameSite=None re-emitidas con el mismo refresh ' +
      'token y el nuevo accessToken.',
    schema: {
      example: {
        success: true,
        accessToken: 'jwt-rotated-access-token',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Refresh token inválido o ausente.',
  })
  // v1.3.0 — refresh is on a known cadence (≤ 1 per access-token
  // lifetime, i.e. at worst once per 30 minutes if the accessToken
  // cookie default is exceeded). The global ThrottlerModule's 4-rps
  // cap was a UX hazard for cold-starts AND for CGNAT mobile users
  // where a single shared egress IP would randomly 429. The
  // defensive countermeasure (X-Device-Id bucket isolation added in
  // app.module.ts) covers the shared-IP case, but the
  // per-user-cadence argument is the primary reason to exempt this
  // route: a legitimate refresh is never user-spammed. See
  // rpi/mobile-cookies-persistence/plan.md T4.1 for the RPI
  // rationale and Risk Mitigation table.
  @SkipThrottle()
  async refreshToken(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // v1.3.0 — refresh token can come from THREE places, in priority order:
    //   1. `req.cookies?.refreshToken`  (the original path; same-site browser)
    //   2. `req.body?.refreshToken`      (mobile WebView path; cookie blocked)
    //   3. `Authorization: Bearer ...`   (header path; mirrors the accessToken's
    //                                     request flow, see jwt.strategy.ts)
    // The Capacitor Android WebView bug (third-party cookie policy blocks
    // Set-Cookie from cross-origin responses) leaves the cookie path silently
    // broken on mobile, so accepting the token via body/header is the
    // v1.3.0 fix. See rpi/mobile-cookies-persistence/.
    const cookieToken = req.cookies?.refreshToken;
    const bodyToken = (req.body as { refreshToken?: string } | undefined)
      ?.refreshToken;
    const authHeader = req.headers?.authorization;
    const headerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : undefined;

    const token = cookieToken || bodyToken || headerToken;

    // v1.3.1 — DIAGNOSTIC on the empty-channel case. This is the
    // precondition for the v1.3.0 production trace where users on
    // Capacitor Android APK saw an unbounded cascade of
    // `POST /api/auth/refresh {}` curls. Logging here lets ops
    // correlate the symptom against the Bitfirewall:: origin
    // (X-Device-Id), the IP/CGNAT bucket, and the X-Forwarded-For
    // chain. NEVER logs token material — only booleans + the buckets.
    //
    // Express Request always carries `headers` at runtime, but a
    // stripped-down test mock (e.g. `{ cookies: {} }` in
    // apps/api/test/auth-cookie-bridge.spec.ts) won't. Reading
    // `req.headers['x-device-id']` against an absent `headers` would
    // throw `TypeError: Cannot read properties of undefined` and mask
    // the real "no refresh token" symptom in the diagnostic log itself.
    // The `?? {}` guard keeps the diagnostic honest on both real reqs
    // (where headers exist) and unit-test fixtures (where they may
    // not).
    if (!token) {
      const headers = (req.headers ?? {}) as Record<string, string | undefined>;
      this.logger.warn(
        `🛡️ /auth/refresh received NO refresh token in any of the ` +
          `three source channels ` +
          `(cookie=${Boolean(cookieToken)} body=${Boolean(bodyToken)} ` +
          `Authorization=${Boolean(headerToken)}). ` +
          `device-id=${headers['x-device-id'] ?? 'none'} ` +
          `remote=${req.socket?.remoteAddress ?? 'unknown'} — ` +
          `v1.3.1 diagnostic.`,
      );
      throw new UnauthorizedException('No refresh token provided');
    }

    try {
      const payload = this.jwtService.verify(token);

      // A refresh credential is not an access credential; keep legacy untyped
      // tokens (`typ === undefined`) valid during deployment cutover.
      if (payload['typ'] !== undefined && payload['typ'] !== 'refresh') {
        throw new UnauthorizedException('Invalid refresh token');
      }

      // Check Redis to ensure the refresh token hasn't been revoked
      // (e.g. by a logout that deleted it from Redis).
      const userId = payload['id'] || payload['sub'];
      // The role for the new access token comes from the row, not from the
      // refresh claim: that claim is a snapshot from sign-in time and a
      // demoted operator's token still carries `superadmin`.
      const { role, epoch } = await this.authService.refreshToken(
        userId,
        token,
      );

      // ... generar nuevo accessToken y setearlo en cookie
      //
      // Claims explícitos, NO `{ ...payload }`: el token de refresco ya
      // trae `iat`/`exp`, y jsonwebtoken rechaza `expiresIn` cuando el
      // payload los incluye ("Bad options.expiresIn option the payload
      // already has an exp property"). Ese throw caía en el catch de
      // abajo, así que /auth/refresh devolvía 401 con cualquier token
      // válido y ninguna sesión podía rotar tras los 30 min de la cookie.
      const newAccessToken = this.jwtService.sign(
        {
          id: payload['id'],
          email: payload['email'],
          role,
          epoch,
          typ: 'access',
        },
        { expiresIn: '7d' },
      );

      this.cookieService.setCookie(res, 'accessToken', newAccessToken);
      this.cookieService.setCookie(res, 'refreshToken', token, {
        maxAge: REFRESH_COOKIE_MAX_AGE,
      });

      // v1.3.0 — also return the new accessToken in the body so
      // non-cookie clients (Capacitor Android WebView third-party cookie
      // block) can persist it via localStorage / CapacitorCookies.set.
      // The refresh-token cookie is unchanged on this call so we don't
      // re-emit it. See rpi/mobile-cookies-persistence/.
      return { success: true, accessToken: newAccessToken };
    } catch (error) {
      // Breadcrumb for the flat 401 below: the client only ever sees
      // "Invalid refresh token", which is indistinguishable from an
      // expired/revoked session, a signature mismatch or a Redis outage.
      this.logger.warn(
        `🔒 /auth/refresh rejected: ${(error as Error)?.message ?? error}`,
      );
      throw new UnauthorizedException('Invalid refresh token');
    }
  }
}
