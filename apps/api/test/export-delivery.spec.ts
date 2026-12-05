import { BadRequestException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  EXPORT_LINK_TTL_DAYS,
  EXPORT_TOKEN_TYPE,
  ExportDeliveryService,
} from '@application/dashboard/services/export-delivery.service';

/**
 * Aviso de exportación lista (11.4): copia en disco, enlace firmado de 7 días,
 * correo con ese enlace y respeto a `emailNotifications`.
 */
describe('ExportDeliveryService', () => {
  const secret = 'test-secret';
  const payload = {
    filename: 'transactions-2026-12-05.pdf',
    contentType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 demo'),
  };

  let uploadDir: string;
  let jwt: JwtService;
  let mailer: { sendTransactional: jest.Mock };
  let settings: { getOrCreateSettings: jest.Mock };
  let logger: { log: jest.Mock; warn: jest.Mock; error: jest.Mock };
  let service: ExportDeliveryService;

  beforeEach(() => {
    uploadDir = mkdtempSync(join(tmpdir(), 'mk58-exports-'));
    process.env.UPLOAD_DIR = uploadDir;
    jwt = new JwtService({ secret });
    mailer = { sendTransactional: jest.fn().mockResolvedValue('msg-id') };
    settings = {
      getOrCreateSettings: jest.fn().mockResolvedValue({
        emailNotifications: true,
      }),
    };
    logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    service = new ExportDeliveryService(
      jwt,
      { get: jest.fn(() => 'https://api.mykinyuu.test') } as never,
      mailer as never,
      settings as never,
      logger as never,
    );
  });

  afterEach(() => {
    rmSync(uploadDir, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
  });

  it('stores the file and emails a link that expires in 7 days', async () => {
    await service.notifyReady({ userId: 7, email: 'ana@example.com', payload });

    expect(mailer.sendTransactional).toHaveBeenCalledTimes(1);
    const [to, template, data] = mailer.sendTransactional.mock.calls[0] as [
      string,
      string,
      { filename: string; downloadUrl: string },
    ];
    expect(to).toBe('ana@example.com');
    expect(template).toBe('export-ready');
    expect(data.filename).toBe(payload.filename);

    const link = new URL(data.downloadUrl);
    expect(link.origin).toBe('https://api.mykinyuu.test');
    expect(link.pathname).toBe('/api/exports/download');

    const token = link.searchParams.get('token');
    expect(token).toBeTruthy();
    const claims = jwt.verify(token as string) as {
      typ: string;
      file: string;
      name: string;
      iat: number;
      exp: number;
    };
    expect(claims.typ).toBe(EXPORT_TOKEN_TYPE);
    expect(claims.name).toBe(payload.filename);
    // El criterio de la historia: el enlace caduca a los 7 días.
    expect(claims.exp - claims.iat).toBe(EXPORT_LINK_TTL_DAYS * 24 * 60 * 60);

    const stored = readdirSync(join(uploadDir, 'exports'));
    expect(stored).toEqual([claims.file]);
    expect(claims.file).toMatch(/^[a-f0-9]{32}\.pdf$/);
    expect(
      readFileSync(join(uploadDir, 'exports', claims.file)).toString(),
    ).toBe('%PDF-1.4 demo');
  });

  it('prunes copies whose 7-day link already expired', async () => {
    const exportsDir = join(uploadDir, 'exports');
    mkdirSync(exportsDir, { recursive: true });
    const stale = join(exportsDir, `${'c'.repeat(32)}.pdf`);
    writeFileSync(stale, 'old export');
    const eightDaysAgo = Date.now() - 8 * 24 * 60 * 60 * 1000;
    utimesSync(stale, new Date(eightDaysAgo), new Date(eightDaysAgo));

    await service.notifyReady({ userId: 7, email: 'ana@example.com', payload });

    const stored = readdirSync(exportsDir);
    expect(stored).not.toContain(`${'c'.repeat(32)}.pdf`);
    expect(stored).toHaveLength(1);
  });

  it('does not store or email anything when the user turned email notifications off', async () => {
    settings.getOrCreateSettings.mockResolvedValueOnce({
      emailNotifications: false,
    });

    await service.notifyReady({ userId: 7, email: 'ana@example.com', payload });

    expect(mailer.sendTransactional).not.toHaveBeenCalled();
    expect(readdirSync(uploadDir)).toEqual([]);
  });

  it('never breaks the download when the mail transport fails', async () => {
    mailer.sendTransactional.mockRejectedValueOnce(new Error('Resend down'));

    await expect(
      service.notifyReady({ userId: 7, email: 'ana@example.com', payload }),
    ).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Resend down'),
    );
    // Sin la URL en el log: seguiría siendo una credencial válida.
    const logged = logger.error.mock.calls.flat().join(' ');
    expect(logged).not.toContain('exports/download?token=');
  });

  it('resolves a valid token to the stored file', async () => {
    await service.notifyReady({ userId: 7, email: 'ana@example.com', payload });
    const [, , data] = mailer.sendTransactional.mock.calls[0] as [
      string,
      string,
      { downloadUrl: string },
    ];
    const token = new URL(data.downloadUrl).searchParams.get('token') as string;

    const download = service.resolveDownload(token);

    expect(download.filename).toBe(payload.filename);
    expect(download.contentType).toBe('application/pdf');
    expect(readFileSync(download.path).toString()).toBe('%PDF-1.4 demo');
  });

  it('rejects a token issued for another purpose', () => {
    const token = jwt.sign({
      typ: 'access',
      file: `${'a'.repeat(32)}.pdf`,
      name: 'x.pdf',
    });

    expect(() => service.resolveDownload(token)).toThrow(BadRequestException);
  });

  it('rejects an expired link', () => {
    const token = jwt.sign(
      { typ: EXPORT_TOKEN_TYPE, file: `${'a'.repeat(32)}.pdf`, name: 'x.pdf' },
      { expiresIn: '-1s' },
    );

    expect(() => service.resolveDownload(token)).toThrow(BadRequestException);
  });

  it('rejects a file name that is not one this service generates', () => {
    const token = jwt.sign({
      typ: EXPORT_TOKEN_TYPE,
      file: '../../etc/passwd',
      name: 'x.pdf',
    });

    expect(() => service.resolveDownload(token)).toThrow(BadRequestException);
  });

  it('reports 404 when the link is valid but the file is gone', () => {
    const token = jwt.sign({
      typ: EXPORT_TOKEN_TYPE,
      file: `${'b'.repeat(32)}.pdf`,
      name: 'x.pdf',
    });

    expect(() => service.resolveDownload(token)).toThrow(NotFoundException);
  });
});
