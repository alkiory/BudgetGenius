import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ExportDeliveryService } from '@application/dashboard/services/export-delivery.service';

/**
 * Descarga de una exportación desde el enlace del correo.
 *
 * Sin `JwtAuthGuard` a propósito: la credencial es el token firmado que viaja
 * en la URL (7 días), igual que en los enlaces de reset o de confirmación. El
 * resto de la API sigue autenticada por sesión.
 */
@ApiTags('exports')
@Controller('exports')
export class ExportDownloadController {
  constructor(private readonly delivery: ExportDeliveryService) {}

  @Get('download')
  @ApiOperation({ summary: 'Descarga una exportación con el token del correo' })
  @ApiQuery({ name: 'token', required: true })
  @ApiResponse({
    status: 200,
    description: 'Binary file stream (Content-Disposition: attachment)',
  })
  @ApiResponse({ status: 400, description: 'Token inválido o caducado' })
  @ApiResponse({ status: 404, description: 'El archivo ya no está disponible' })
  download(@Query('token') token: string, @Res() res: Response): void {
    const { path, filename, contentType } = this.delivery.resolveDownload(
      token ?? '',
    );

    res.setHeader('Content-Type', contentType);
    // El archivo lo genera el servidor: que el navegador no adivine otro tipo.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(path, filename);
  }
}
