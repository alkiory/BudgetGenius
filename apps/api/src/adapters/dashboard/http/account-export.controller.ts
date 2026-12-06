import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AccountExportService,
  AccountExportFormat,
} from '@application/dashboard/services/account-export.service';
import { resolveExportLocale } from '@application/dashboard/services/export/export-kit';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';

/** Every export query is a plain UTC calendar day; anything else is refused
 * before it can reach a `Date` that silently rolls over (2026-02-31). */
function parseIsoDay(value: string, field: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) {
    throw new BadRequestException(`Invalid "${field}" date. Use YYYY-MM-DD.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new BadRequestException(`Invalid "${field}" date.`);
  }
  return date;
}

@ApiTags('Account')
@Controller('account')
@UseGuards(JwtAuthGuard)
export class AccountExportController {
  constructor(private readonly exportSvc: AccountExportService) {}

  /**
   * The user's own copy of their data (GDPR access/portability): transactions,
   * budgets and savings goals for a period of at most three years. The user
   * id always comes from the JWT, so one account cannot ask for another's
   * file.
   */
  @Get('export')
  @ApiOperation({
    summary: 'Download your transactions, budgets and goals for a period',
  })
  @ApiQuery({ name: 'format', required: true, enum: ['csv', 'pdf', 'excel'] })
  @ApiQuery({ name: 'from', required: true, example: '2024-01-01' })
  @ApiQuery({ name: 'to', required: true, example: '2026-12-31' })
  @ApiQuery({
    name: 'locale',
    required: false,
    enum: ['en-US', 'es-CO'],
    description: 'Label language inside the file. Defaults to en-US.',
  })
  @ApiProduces(
    'text/csv',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiResponse({
    status: 200,
    description: 'Binary file stream (Content-Disposition: attachment)',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid format, dates, order or range over three years',
  })
  async export(
    @Req() req,
    @Res() res: Response,
    @Query('format') format: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('locale') localeParam?: string,
  ): Promise<void> {
    const normalized = (format ?? '').toLowerCase() as AccountExportFormat;
    if (
      normalized !== 'csv' &&
      normalized !== 'pdf' &&
      normalized !== 'excel'
    ) {
      throw new BadRequestException(
        `Invalid format "${format}". Allowed values: csv | pdf | excel.`,
      );
    }

    const fromDate = parseIsoDay(from, 'from');
    const toDate = parseIsoDay(to, 'to');
    const payload = await this.exportSvc.export(
      req.user.userId,
      fromDate,
      toDate,
      normalized,
      resolveExportLocale(localeParam),
    );

    res.setHeader('Content-Type', payload.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${payload.filename}"`,
    );
    res.setHeader('Content-Length', payload.buffer.length.toString());
    res.send(payload.buffer);
  }
}
