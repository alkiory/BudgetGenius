import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggingService } from '@infrastructure/log/logger.service';
import { ResendMailerService } from './resend-mailer.service';

/**
 * Una sola instancia del mailer para todo el proceso.
 *
 * Antes cada módulo que enviaba correo (auth, superadmin, dashboard) declaraba
 * `ResendMailerService` en sus `providers`, así que Nest creaba una instancia
 * por módulo y los contadores de intentos/éxitos/fallos y la línea de
 * `📊 Mailer counter milestone` se repartían entre varias copias: el total que
 * veía ops nunca era el del proceso. Con este módulo hay un único proveedor y
 * los módulos lo importan en lugar de volver a declararlo.
 */
@Module({
  imports: [ConfigModule],
  providers: [ResendMailerService, LoggingService],
  exports: [ResendMailerService],
})
export class MailModule {}
