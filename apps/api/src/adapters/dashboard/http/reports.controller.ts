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
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import {
  ReportExportService,
  ReportFormat,
} from '@application/dashboard/services/report-export.service';
import { resolveExportLocale } from '@application/dashboard/services/export/export-kit';
import { ExportDeliveryService } from '@application/dashboard/services/export-delivery.service';
import { ReportService } from '@application/dashboard/services/reports.service';

@ApiTags('reports')
@Controller('reports')
@UseGuards(JwtAuthGuard)
export class ReportsController {
  constructor(
    private svc: ReportService,
    private exportSvc: ReportExportService,
    private exportDelivery: ExportDeliveryService,
  ) {}

  @Get('overview')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Monthly income vs expenses overview' })
  @ApiQuery({ name: 'year', required: false, example: 2025 })
  @ApiQuery({ name: 'start', required: false, example: '2026-01-01' })
  @ApiQuery({ name: 'end', required: false, example: '2027-01-01' })
  @ApiResponse({ status: 200, description: 'Overview data' })
  getOverview(
    @Query('year') year: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Req() req,
  ) {
    if (start || end) {
      if (!start || !end)
        throw new BadRequestException('Both start and end are required.');
      const startDate = new Date(start);
      const endDate = new Date(end);
      if (
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime()) ||
        startDate >= endDate
      ) {
        throw new BadRequestException('Invalid report date range.');
      }
      return this.svc.getOverviewForRange({
        start: startDate,
        end: endDate,
        userId: req.user.userId,
      });
    }
    if (!year || !Number.isFinite(Number(year)))
      throw new BadRequestException('Provide a year or a date range.');
    return this.svc.getOverview({
      year: Number(year),
      userId: req.user.userId,
    });
  }

  @Get('categories')
  @ApiOperation({ summary: 'Expense breakdown by category' })
  @ApiQuery({ name: 'start' })
  @ApiQuery({ name: 'end' })
  getByCategory(
    @Query('start') start: string,
    @Query('end') end: string,
    @Req() req,
  ) {
    return this.svc.getByCategory({
      start: new Date(start),
      end: new Date(end),
      userId: req.user.userId,
    });
  }

  @Get('weekly')
  @ApiOperation({ summary: 'Expense trend for a selected period' })
  @ApiResponse({ status: 200 })
  @ApiQuery({ name: 'start', required: false })
  @ApiQuery({ name: 'end', required: false })
  getWeekly(
    @Query('start') start: string,
    @Query('end') end: string,
    @Req() req,
  ) {
    if (Boolean(start) !== Boolean(end))
      throw new BadRequestException('Both start and end are required.');
    const startDate = start ? new Date(start) : undefined;
    const endDate = end ? new Date(end) : undefined;
    if (
      startDate &&
      endDate &&
      (Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime()) ||
        startDate >= endDate)
    ) {
      throw new BadRequestException('Invalid report date range.');
    }
    return this.svc.getWeekly({
      userId: req.user.userId,
      start: startDate,
      end: endDate,
    });
  }

  @Get('savings')
  @ApiOperation({ summary: 'Savings growth per month' })
  @ApiQuery({ name: 'year', required: true })
  getSavings(@Query('year') year: string, @Req() req) {
    return this.svc.getSavings({
      year: this.parseYear(year),
      userId: req.user.userId,
    });
  }

  @Get('insights')
  @ApiOperation({ summary: 'Financial metrics calculated from transactions' })
  @ApiQuery({ name: 'year', required: true })
  @ApiResponse({ status: 200, description: 'Text insights' })
  getInsights(@Query('year') year: string, @Req() req) {
    const yearNumber = this.parseYear(year);
    return this.svc
      .getFinancialMetrics({ year: yearNumber, userId: req.user.userId })
      .then((data) => ({ data, year: yearNumber }));
  }

  /** Query parameters arrive as strings; never pass one into date math. */
  private parseYear(year: string): number {
    const value = Number(year);
    if (!year?.trim() || !Number.isInteger(value) || value < 1900) {
      throw new BadRequestException('Invalid report year.');
    }
    return value;
  }

  /**
   * Streams a downloadable report (PDF or Excel) for the given year. The
   * request is authenticated via JwtAuthGuard (set at the controller
   * level), so the export is always scoped to req.user.userId.
   *
   * The response is binary; the controller sets the Content-Type and
   * Content-Disposition headers directly and hands the Buffer to Express.
   */
  @Get('export')
  @ApiOperation({
    summary: 'Download a PDF or Excel report for the requested year',
  })
  @ApiQuery({
    name: 'format',
    required: true,
    enum: ['pdf', 'excel'],
    description:
      'Output format. "pdf" streams application/pdf; "excel" streams application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.',
  })
  @ApiQuery({
    name: 'year',
    required: true,
    type: Number,
    example: 2025,
  })
  @ApiQuery({
    name: 'locale',
    required: false,
    enum: ['en-US', 'es-CO'],
    description:
      'Optional UI locale used to localize month names (and a few English labels) inside the report. Defaults to en-US.',
  })
  @ApiProduces(
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiResponse({
    status: 200,
    description: 'Binary file stream (Content-Disposition: attachment)',
  })
  @ApiResponse({ status: 400, description: 'Invalid format or year' })
  async export(
    @Req() req,
    @Res() res: Response,
    @Query('format') format: string,
    @Query('year') year: string,
    @Query('locale') localeParam?: string,
  ): Promise<void> {
    const normalized = (format ?? '').toLowerCase() as ReportFormat;
    if (normalized !== 'pdf' && normalized !== 'excel') {
      throw new BadRequestException(
        `Invalid format "${format}". Allowed values: pdf | excel.`,
      );
    }

    const currentYear = new Date().getFullYear();
    const yearNumber = Number(year);
    // Guard against fat-finger values that would otherwise scan a useless
    // Postgres range. Upper bound = current year + 5 keeps some room for
    // back-fill scenarios while still rejecting obviously bad input.
    if (
      !year ||
      Number.isNaN(yearNumber) ||
      yearNumber < 1900 ||
      yearNumber > currentYear + 5
    ) {
      throw new BadRequestException(
        `Invalid year "${year}". Provide a numeric year between 1900 and ${
          currentYear + 5
        }.`,
      );
    }

    const userId = req.user.userId;
    // Locale is optional and validated at the coercion layer — anything
    // outside the supported set quietly falls back to en-US so the
    // report still renders.
    const locale = resolveExportLocale(localeParam);
    const payload = await this.exportSvc.export(
      userId,
      yearNumber,
      normalized,
      locale,
    );

    res.setHeader('Content-Type', payload.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${payload.filename}"`,
    );
    res.setHeader('Content-Length', payload.buffer.length.toString());
    // Disable Nest's auto-content-length recomputation; we already set it.
    res.send(payload.buffer);

    // Best-effort, como en la exportación de movimientos: el archivo ya se
    // está enviando y el aviso respeta la preferencia de correo del usuario.
    void this.exportDelivery.notifyReady({
      userId,
      email: req.user.email,
      payload,
    });
  }
}
