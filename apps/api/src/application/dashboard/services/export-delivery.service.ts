import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { existsSync } from 'fs';
import { mkdir, readdir, stat, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { LoggingService } from '@infrastructure/log/logger.service';
import { ResendMailerService } from '@infrastructure/mail/resend-mailer.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import { EXPORT_CONTENT_TYPE, ExportPayload } from './export/export-kit';

/**
 * Enlace de descarga de una exportación (11.4).
 *
 * La exportación se sigue devolviendo al navegador como hasta ahora; esto
 * además deja una copia en disco, firma un enlace y avisa por correo. El token
 * es la credencial del endpoint público de descarga, igual que en el reset de
 * contraseña, y caduca a los 7 días.
 */
export const EXPORT_TOKEN_TYPE = 'export-download';
export const EXPORT_LINK_TTL_DAYS = 7;

const EXPORT_LINK_TTL = '7d';

/** Solo nombres que genera `notifyReady`; nada de rutas del cliente. */
const STORED_FILE = /^[a-f0-9]{32}\.(pdf|xlsx)$/;

const CONTENT_TYPE: Record<string, string> = {
  pdf: EXPORT_CONTENT_TYPE.pdf,
  xlsx: EXPORT_CONTENT_TYPE.excel,
};

export interface ExportDownload {
  path: string;
  filename: string;
  contentType: string;
}

@Injectable()
export class ExportDeliveryService {
  /** Mismo directorio base que las imágenes del backoffice. */
  private readonly directory = join(
    process.env.UPLOAD_DIR || process.cwd(),
    'exports',
  );

  constructor(
    private readonly jwt: JwtService,
    private readonly configService: ConfigService,
    private readonly mailer: ResendMailerService,
    private readonly userSettingsService: UserSettingsService,
    private readonly logger: LoggingService,
  ) {}

  /**
   * Guarda el archivo y envía el aviso. Nunca lanza: el usuario ya tiene su
   * descarga en curso y un fallo de correo no debe romperla.
   */
  async notifyReady(params: {
    userId: number;
    email?: string;
    payload: ExportPayload;
  }): Promise<void> {
    const { userId, email, payload } = params;

    try {
      if (!email) {
        this.logger.warn(
          `📎 Export ready for user ${userId} but the session carries no email`,
        );
        return;
      }

      // Preferencia del usuario: apagar "notificaciones por email" silencia
      // este aviso, igual que el resto de correos transaccionales.
      const settings = await this.userSettingsService.getOrCreateSettings(
        userId,
      );
      if (settings.emailNotifications === false) return;

      const extension = payload.filename.split('.').pop()?.toLowerCase();
      if (!extension || !CONTENT_TYPE[extension]) {
        this.logger.warn(
          `📎 Export ${payload.filename} has no downloadable extension`,
        );
        return;
      }

      const stored = `${randomBytes(16).toString('hex')}.${extension}`;
      await mkdir(this.directory, { recursive: true });
      await this.pruneExpired();
      await writeFile(join(this.directory, stored), payload.buffer);

      const token = this.jwt.sign(
        {
          typ: EXPORT_TOKEN_TYPE,
          sub: userId,
          file: stored,
          name: payload.filename,
        },
        { expiresIn: EXPORT_LINK_TTL },
      );

      const downloadUrl = `${this.apiBaseUrl()}/api/exports/download?token=${token}`;
      await this.mailer.sendTransactional(email, 'export-ready', {
        filename: payload.filename,
        downloadUrl,
      });

      this.logger.log(
        `📎 Export ready email sent to ${email} (${payload.filename})`,
      );
    } catch (error) {
      // Sin URL en el log: el enlace es una credencial durante 7 días.
      this.logger.error(
        `🚨 Export notification failed for user ${userId}: ${
          (error as Error).message
        }`,
      );
    }
  }

  /**
   * Valida el token del correo y resuelve el archivo a servir.
   *
   * Mismo 400 para firma inválida, caducado, propósito equivocado o nombre
   * fuera del patrón; un 404 solo cuando el enlace era válido y el archivo ya
   * no está.
   */
  resolveDownload(token: string): ExportDownload {
    let payload: { typ?: string; file?: string; name?: string };
    try {
      payload = this.jwt.verify(token ?? '');
    } catch {
      throw new BadRequestException(
        'This download link is invalid or has expired',
      );
    }

    if (
      payload.typ !== EXPORT_TOKEN_TYPE ||
      typeof payload.file !== 'string' ||
      !STORED_FILE.test(payload.file)
    ) {
      throw new BadRequestException(
        'This download link is invalid or has expired',
      );
    }

    const path = join(this.directory, payload.file);
    if (!existsSync(path)) {
      throw new NotFoundException('This export is no longer available');
    }

    const extension = payload.file.split('.').pop() as string;
    return {
      path,
      filename: typeof payload.name === 'string' ? payload.name : payload.file,
      contentType: CONTENT_TYPE[extension],
    };
  }

  /**
   * Borra copias cuyo enlace ya caducó. Sin esto cada exportación dejaría un
   * archivo para siempre; el directorio es un buffer de 7 días, no un archivo
   * histórico. Un fallo al podar no impide generar el nuevo archivo.
   */
  private async pruneExpired(): Promise<void> {
    const cutoff = Date.now() - EXPORT_LINK_TTL_DAYS * 24 * 60 * 60 * 1000;
    let entries: string[];
    try {
      entries = await readdir(this.directory);
    } catch {
      return; // El directorio aún no existe: lo crea la llamada que nos invoca.
    }

    await Promise.all(
      entries.map(async (entry) => {
        const file = join(this.directory, entry);
        const stats = await stat(file).catch(() => null);
        if (stats?.isFile() && stats.mtimeMs < cutoff) {
          await unlink(file).catch(() => undefined);
        }
      }),
    );
  }

  /** Origen público de la API, tal y como lo ve el buzón del usuario. */
  private apiBaseUrl(): string {
    const configured = this.configService.get<string>('PUBLIC_API_URL')?.trim();
    return (configured || 'http://localhost:5000').replace(/\/+$/, '');
  }
}
