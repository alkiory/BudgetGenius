/**
 * 11.2 — welcome email and mailbox confirmation.
 *
 * The welcome send is best-effort by design: signup has already committed the
 * account and the session, so a Resend failure must be logged, never surfaced.
 * The confirmation link is a purpose-tagged JWT, so these tests also pin that
 * a refresh/access token cannot be replayed as a verification link.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { AuthService } from '@application/auth/auth.service';
import { UserRepositoryImpl } from '@adapters/user/persistence/user.repository';
import { RedisService } from '@infrastructure/config/redis.service';
import { LoggingService } from '@infrastructure/log/logger.service';
import { PasswordResetRepository } from '@adapters/auth/persistence/password-reset.repository';
import { ResendMailerService } from '@infrastructure/mail/resend-mailer.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import { TokenEpochService } from '@application/auth/token-epoch.service';
import { User } from '@domain/user/user.entity';

const newUser = {
  id: 7,
  name: 'Nueva Usuaria',
  surname: null,
  email: 'new@example.com',
  password: 'hashed',
  authProvider: 'email',
  role: 'user',
  refreshToken: null,
  isPremium: true,
  emailVerifiedAt: null,
} as unknown as User;

const signupDto = {
  name: 'Nueva Usuaria',
  email: 'new@example.com',
  password: '#Password123',
  authProvider: 'email' as const,
  role: 'user',
};

describe('AuthService — welcome email and mailbox confirmation', () => {
  let service: AuthService;
  let userRepository: {
    findByEmail: jest.Mock;
    createUser: jest.Mock;
    findById: jest.Mock;
    markEmailVerified: jest.Mock;
  };
  let jwt: { sign: jest.Mock; verify: jest.Mock };
  let mailer: { sendTransactional: jest.Mock };
  let logger: { log: jest.Mock; warn: jest.Mock; error: jest.Mock };
  let configGet: jest.Mock;

  beforeEach(async () => {
    userRepository = {
      findByEmail: jest.fn().mockResolvedValue(null),
      createUser: jest.fn().mockResolvedValue(newUser),
      findById: jest.fn().mockResolvedValue(newUser),
      markEmailVerified: jest.fn().mockResolvedValue(undefined),
    };
    jwt = {
      sign: jest.fn(() => 'signed-token'),
      verify: jest.fn(),
    };
    mailer = {
      sendTransactional: jest.fn().mockResolvedValue('msg-id'),
    };
    logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    configGet = jest.fn((key: string) =>
      key === 'FRONTEND_URL' ? 'https://app.test' : undefined,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UserRepositoryImpl, useValue: userRepository },
        { provide: JwtService, useValue: jwt },
        {
          provide: RedisService,
          useValue: {
            get: jest.fn(),
            set: jest.fn().mockResolvedValue(undefined),
            incr: jest.fn(),
            delete: jest.fn(),
          },
        },
        { provide: LoggingService, useValue: logger },
        {
          provide: TokenEpochService,
          useValue: {
            current: jest.fn().mockResolvedValue(0),
            bump: jest.fn().mockResolvedValue(1),
          },
        },
        {
          provide: PasswordResetRepository,
          useValue: { saveToken: jest.fn(), findToken: jest.fn() },
        },
        { provide: DataSource, useValue: { createQueryRunner: jest.fn() } },
        { provide: ConfigService, useValue: { get: configGet } },
        { provide: ResendMailerService, useValue: mailer },
        {
          provide: UserSettingsService,
          useValue: { getOrCreateSettings: jest.fn().mockResolvedValue({}) },
        },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('sends the welcome template with a 24 h confirmation link on a new signup', async () => {
    const result = await service.signup(signupDto);

    expect(result.isNewUser).toBe(true);
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: newUser.id,
        email: newUser.email,
        typ: 'email-verify',
      }),
      { expiresIn: '24h' },
    );
    expect(mailer.sendTransactional).toHaveBeenCalledWith(
      newUser.email,
      'welcome',
      {
        name: newUser.name,
        verifyUrl: 'https://app.test/auth/verify-email?token=signed-token',
      },
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('points the confirmation link at the canonical site when FRONTEND_URL is the old Firebase host', async () => {
    // The old host still answers, so the mail would work but send the user to
    // the site this project left behind.
    configGet.mockImplementation((key: string) =>
      key === 'FRONTEND_URL' ? 'https://budgetgeniusia.web.app' : undefined,
    );

    await service.signup(signupDto);

    expect(mailer.sendTransactional).toHaveBeenCalledWith(
      newUser.email,
      'welcome',
      {
        name: newUser.name,
        verifyUrl:
          'https://mykinyuu.alkiory.com/auth/verify-email?token=signed-token',
      },
    );
  });

  it('still sends the welcome email when FRONTEND_URL is missing', async () => {
    // The canonical origin is compiled in, so a missing value no longer
    // trades the confirmation mail for nothing.
    configGet.mockImplementation(() => undefined);

    await service.signup(signupDto);

    expect(mailer.sendTransactional).toHaveBeenCalledWith(
      newUser.email,
      'welcome',
      {
        name: newUser.name,
        verifyUrl:
          'https://mykinyuu.alkiory.com/auth/verify-email?token=signed-token',
      },
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('keeps the signup successful when the welcome email cannot be sent', async () => {
    mailer.sendTransactional.mockRejectedValueOnce(
      new Error('Resend transport error: daily cap exceeded'),
    );

    const result = await service.signup(signupDto);

    expect(result.isNewUser).toBe(true);
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Welcome email failed'),
    );
  });

  it('does not send a confirmation link to Google sign-ins', async () => {
    userRepository.createUser.mockResolvedValueOnce({
      ...newUser,
      authProvider: 'google',
      password: null,
    });

    await service.signup(signupDto);

    expect(mailer.sendTransactional).not.toHaveBeenCalled();
  });

  it('stamps the confirmation and answers with the account email', async () => {
    jwt.verify.mockReturnValue({
      sub: newUser.id,
      email: newUser.email,
      typ: 'email-verify',
    });

    const result = await service.verifyEmail('signed-token');

    expect(userRepository.markEmailVerified).toHaveBeenCalledWith(newUser.id);
    expect(result).toEqual({
      message: '✅ Email verified',
      email: newUser.email,
    });
  });

  it('is idempotent: an already confirmed account keeps its original timestamp', async () => {
    jwt.verify.mockReturnValue({
      sub: newUser.id,
      email: newUser.email,
      typ: 'email-verify',
    });
    userRepository.findById.mockResolvedValueOnce({
      ...newUser,
      emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    });

    await service.verifyEmail('signed-token');

    expect(userRepository.markEmailVerified).not.toHaveBeenCalled();
  });

  it('rejects an expired or tampered link with a 400', async () => {
    jwt.verify.mockImplementationOnce(() => {
      throw new Error('jwt expired');
    });

    await expect(service.verifyEmail('garbage')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(userRepository.markEmailVerified).not.toHaveBeenCalled();
  });

  it('refuses an access or refresh token replayed as a confirmation link', async () => {
    jwt.verify.mockReturnValue({
      sub: newUser.id,
      email: newUser.email,
      typ: 'refresh',
    });

    await expect(service.verifyEmail('refresh-token')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('answers 404 when the account behind the link no longer exists', async () => {
    jwt.verify.mockReturnValue({
      sub: 999,
      email: 'gone@example.com',
      typ: 'email-verify',
    });
    userRepository.findById.mockResolvedValueOnce(null);

    await expect(service.verifyEmail('signed-token')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
