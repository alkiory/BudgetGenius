import { CreateTransactionDto } from '@application/dashboard/dto/create-transaction.dto';
import { ImportTransactionsDto } from '@application/dashboard/dto/import-transactions.dto';
import { UpdateTransactionDto } from '@application/dashboard/dto/update-transaction.dto';
import { TransactionExportService } from '@application/dashboard/services/transaction-export.service';
import { ExportDeliveryService } from '@application/dashboard/services/export-delivery.service';
import {
  ExportFormat,
  resolveExportLocale,
} from '@application/dashboard/services/export/export-kit';
import { TransactionService } from '@application/dashboard/services/transaction.service';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import { LoggingService } from '@infrastructure/log/logger.service';
import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  UseGuards,
  UseFilters,
  Put,
  Delete,
  BadRequestException,
  NotFoundException,
  Query,
  Headers,
  Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiQuery,
  ApiHeader,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { EntityNotFoundExceptionFilter } from './filters/entity-not-found.filter';

@ApiTags('Transactions')
@Controller('transactions')
@UseGuards(JwtAuthGuard)
// Repos here use `findOneOrFail`, whose `EntityNotFoundError` would otherwise
// surface as a 500 on a foreign/unknown id instead of a 404.
@UseFilters(EntityNotFoundExceptionFilter)
export class TransactionController {
  constructor(
    private readonly transactionService: TransactionService,
    private readonly transactionExportService: TransactionExportService,
    private readonly exportDelivery: ExportDeliveryService,
    private readonly logger: LoggingService,
  ) {}

  // #region Create Transaction
  @Post()
  @ApiOperation({ summary: 'Creates a new transaction' })
  @ApiParam({
    name: 'category',
    description: 'Category of the transaction',
    required: true,
    type: String,
    example: 'Food',
  })
  @ApiParam({
    name: 'description',
    description: 'Description of the transaction',
    required: true,
    type: String,
    example: 'Food Groceries',
  })
  @ApiParam({
    name: 'amount',
    description: 'Amount of the transaction',
    required: true,
    type: Number,
    example: 50,
  })
  @ApiParam({
    name: 'recurrence',
    description:
      'Optional recurrence label (e.g. "Monthly", "Bi-weekly"). Only meaningful for rows that represent recurring income — nullable.',
    required: false,
    type: String,
    example: 'Monthly',
  })
  @ApiResponse({
    status: 201,
    description: 'Transaction created successfully',
    schema: {
      example: {
        message: 'Transaction created successfully',
        transaction: {
          id: 1,
          description: 'Groceries',
          category: 'Food',
          amount: 50,
          recurrence: 'Monthly',
          userId: 1,
        },
      },
    },
  })
  @ApiBody({
    description: 'Transaction data',
    type: CreateTransactionDto,
    required: true,
    examples: {
      example: {
        value: {
          date: '2025-04-12T23:50:00.528Z',
          category: 'Food',
          description: 'Groceries',
          amount: 50,
          recurrence: 'Monthly',
        },
      },
    },
  })
  async createTransaction(
    @Body() dto: Omit<CreateTransactionDto, 'id'>,
    @Req() req,
  ) {
    const userId = req.user.userId;
    if (!userId) {
      throw new NotFoundException(
        'POST /transactions => User ID not found in request',
      );
    }
    const transaction = await this.transactionService.createTransaction(
      userId,
      dto,
    );
    return {
      message: '📊 Transaction created successfully',
      transaction,
    };
  }

  @Post('import')
  @ApiOperation({
    summary: 'Import transactions in one request',
    description:
      'Send an Idempotency-Key (8-128 chars of [A-Za-z0-9_-]) to make retries safe: the same key + payload replays the stored outcome; a reused key with a different payload returns 409.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description:
      'Optional idempotency key. Required for replay-safe imports; retries with the same payload are not inserted twice.',
    required: false,
  })
  @ApiResponse({ status: 201, description: 'Transactions imported' })
  @ApiResponse({
    status: 409,
    description: 'Idempotency-Key reused with a different payload',
  })
  async importTransactions(
    @Body() dto: ImportTransactionsDto,
    @Req() req,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.transactionService.importTransactions(
      req.user.userId,
      dto.transactions,
      idempotencyKey,
      dto.categories,
    );
  }
  // #endregion Create Transaction

  // #region Get Transactions
  @Get()
  @ApiOperation({ summary: 'Get transactions by user' })
  @ApiQuery({
    name: 'offset',
    description: 'Offset of the transactions',
    type: Number,
    example: 0,
  })
  @ApiQuery({
    name: 'limit',
    description: 'Limit of the transactions',
    type: Number,
    example: 10,
  })
  @ApiQuery({
    name: 'type',
    description:
      'Optional sign-convention filter. "income" returns transactions with amount > 0 (Phase 3 strangler facade for the legacy /incomes endpoint); "expense" returns amount < 0; omitted returns all transactions (default).',
    required: false,
    type: String,
    enum: ['income', 'expense'],
    example: 'income',
  })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['personal', 'group'],
    description:
      'personal (default) lists the caller\'s own rows; group lists the rows a family member published.',
  })
  @ApiResponse({
    status: 200,
    description: 'Transactions retrieved successfully',
    schema: {
      example: {
        transactions: [
          {
            id: 1,
            description: 'Groceries',
            category: 'Food',
            amount: 50,
            status: 'completed',
            userId: 1,
          },
          {
            id: 2,
            description: 'Rent',
            category: 'Bills',
            amount: 1000,
            status: 'completed',
            userId: 1,
          },
        ],
      },
    },
  })
  async getTransactions(
    @Req() req,
    @Query('offset') offset = 0,
    @Query('limit') limit = 50,
    @Query('type') type?: 'income' | 'expense',
    @Query('scope') scope?: string,
  ) {
    const userId = req.user.userId;
    return this.transactionService.getTransactionsByUser({
      userId,
      offset,
      limit,
      type,
      scope: scope === 'group' ? 'group' : 'personal',
    });
  }
  /**
   * Downloads the ledger as PDF or Excel, narrowed by the same filters the
   * transactions table applies in the browser (inclusive dates, category
   * names, signed amount bounds). `scope` picks which ledger the rows come
   * from, exactly like the list: the caller's own by default, the family's
   * published rows for `group`. The user id always comes from the JWT.
   */
  @Get('export')
  @ApiOperation({
    summary: 'Download the filtered transactions as PDF or Excel',
  })
  @ApiQuery({ name: 'format', required: true, enum: ['pdf', 'excel'] })
  @ApiQuery({ name: 'locale', required: false, enum: ['en-US', 'es-CO'] })
  @ApiQuery({ name: 'dateFrom', required: false, example: '2026-01-01' })
  @ApiQuery({ name: 'dateTo', required: false, example: '2026-12-31' })
  @ApiQuery({
    name: 'categories',
    required: false,
    description: 'Comma-separated category names. Omit for every category.',
  })
  @ApiQuery({ name: 'minAmount', required: false, type: Number })
  @ApiQuery({ name: 'maxAmount', required: false, type: Number })
  @ApiQuery({ name: 'type', required: false, enum: ['income', 'expense'] })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['personal', 'group'],
    description:
      'personal (default) exports the caller\'s rows; group exports the family\'s published ones.',
  })
  @ApiResponse({
    status: 200,
    description: 'Binary file stream (Content-Disposition: attachment)',
  })
  @ApiResponse({ status: 400, description: 'Invalid format, dates or amounts' })
  async exportTransactions(
    @Req() req,
    @Res() res: Response,
    @Query('format') format: string,
    @Query('locale') localeParam?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('categories') categories?: string,
    @Query('minAmount') minAmount?: string,
    @Query('maxAmount') maxAmount?: string,
    @Query('type') type?: string,
    @Query('scope') scope?: string,
  ): Promise<void> {
    const normalized = (format ?? '').toLowerCase() as ExportFormat;
    if (normalized !== 'pdf' && normalized !== 'excel') {
      throw new BadRequestException(
        `Invalid format "${format}". Allowed values: pdf | excel.`,
      );
    }

    if (dateFrom || dateTo) {
      const from = dateFrom ? new Date(dateFrom) : null;
      const to = dateTo ? new Date(dateTo) : null;
      if (
        (from && Number.isNaN(from.getTime())) ||
        (to && Number.isNaN(to.getTime())) ||
        (from && to && from > to)
      ) {
        throw new BadRequestException('Invalid export date range.');
      }
    }

    const parseAmount = (value: string | undefined): number | undefined => {
      if (value === undefined || value === '') return undefined;
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) {
        throw new BadRequestException(`Invalid amount "${value}".`);
      }
      return parsed;
    };
    const min = parseAmount(minAmount);
    const max = parseAmount(maxAmount);
    if (min !== undefined && max !== undefined && min > max) {
      throw new BadRequestException('Invalid export amount range.');
    }

    if (type !== undefined && type !== 'income' && type !== 'expense') {
      throw new BadRequestException(`Invalid type "${type}".`);
    }

    // Any Spanish variant renders Spanish labels; anything else falls back to
    // English so the file always renders, matching the report export.
    const locale = resolveExportLocale(localeParam);
    const payload = await this.transactionExportService.export(
      req.user.userId,
      {
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        categories: (categories ?? '')
          .split(',')
          .map((category) => category.trim())
          .filter(Boolean),
        minAmount: min,
        maxAmount: max,
        type: type as 'income' | 'expense' | undefined,
      },
      normalized,
      locale,
      scope === 'group' ? 'group' : 'personal',
    );

    res.setHeader('Content-Type', payload.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${payload.filename}"`,
    );
    res.setHeader('Content-Length', payload.buffer.length.toString());
    res.send(payload.buffer);

    // El correo con el enlace de 7 días no retrasa la descarga: se lanza sin
    // esperarlo y el servicio captura sus propios errores (incluida la
    // preferencia del usuario, que puede silenciar estos avisos).
    void this.exportDelivery.notifyReady({
      userId: req.user.userId,
      email: req.user.email,
      payload,
    });
  }

  // #endregion Get Transactions

  // #region Update Transaction
  @Put()
  @ApiOperation({ summary: 'Updates a transaction' })
  @ApiParam({
    name: 'id',
    description: 'ID of the transaction',
    required: true,
    type: Number,
    example: 1,
  })
  @ApiParam({
    name: 'description',
    description: 'Description of the transaction',
    required: true,
    type: String,
    example: 'Groceries',
  })
  @ApiParam({
    name: 'category',
    description: 'Category of the transaction',
    required: true,
    type: String,
    example: 'Food',
  })
  @ApiParam({
    name: 'amount',
    description: 'Amount of the transaction',
    required: true,
    type: Number,
    example: 50,
  })
  @ApiParam({
    name: 'recurrence',
    description:
      'Optional recurrence label for the transaction (e.g. "Monthly"). Nullable; absent in payload preserves the existing value.',
    required: false,
    type: String,
    example: 'Monthly',
  })
  @ApiBody({
    description: 'Transaction data',
    type: UpdateTransactionDto,
    required: true,
    examples: {
      example: {
        value: {
          id: 1,
          date: '2025-04-12T23:50:00.528Z',
          category: 'Food',
          description: 'Groceries',
          amount: 50,
          recurrence: 'Monthly',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Transaction updated successfully',
    schema: {
      example: {
        message: 'Transaction updated successfully',
        transaction: {
          id: 1,
          description: 'Groceries',
          category: 'Food',
          amount: 50,
          recurrence: 'Monthly',
          userId: 1,
        },
      },
    },
  })
  async updateTransaction(@Body() dto: UpdateTransactionDto, @Req() req) {
    const userId = req.user.userId;
    // Awaited so a failed write is an error, not a silent 200 (audit I1 / T0.7).
    await this.transactionService.updateTransaction(userId, dto);
    return {
      message: '📈 Transaction updated successfully',
      transaction: dto,
    };
  }
  // #endregion Update Transaction

  // #region Delete All Transactions
  @Delete('all')
  @ApiOperation({ summary: 'Deletes all transactions' })
  @ApiResponse({
    status: 200,
    description: 'All transactions deleted successfully',
    schema: {
      example: {
        message: 'All transactions deleted successfully',
      },
    },
  })
  async deleteAllTransactions(
    @Req() req,
    @Body() body: { transactions?: number[] },
  ) {
    const userId = req.user.userId;
    // Single wire shape: the web client — and the Capacitor WebView, which
    // bundles the same build — always sends `{ transactions: [...] }`.
    await this.transactionService.deleteAllTransactions(
      userId,
      body?.transactions ?? [],
    );
    return {
      message: '🗑️ All transactions deleted successfully',
    };
  }

  // #endregion Delete Transactions

  // #region Delete Transaction
  @Delete(':id')
  @ApiOperation({ summary: 'Deletes a transaction' })
  @ApiParam({
    name: 'id',
    description: 'ID of the transaction',
    required: true,
    type: Number,
    example: 1,
  })
  @ApiResponse({
    status: 200,
    description: 'Transaction deleted successfully',
    schema: {
      example: {
        message: 'Transaction deleted successfully',
        transaction: {
          id: 1,
          description: 'Groceries',
          category: 'Food',
          amount: 50,
          status: 'completed',
          userId: 1,
        },
      },
    },
  })
  async deleteTransaction(@Req() req) {
    const userId = req.user.userId;
    const transactionId = parseInt(req.params.id, 10);

    if (isNaN(transactionId)) {
      throw new BadRequestException('Transaction ID must be a number');
    }

    const wasDeleted = await this.transactionService.deleteTransaction(
      transactionId,
      userId,
    );

    if (!wasDeleted) {
      throw new NotFoundException(
        'Transaction not found or does not belong to the user',
      );
    }

    this.logger.log(
      `Transaction with ID ${transactionId} deleted successfully`,
    );
    return {
      message: '📉 Transaction deleted successfully',
    };
  }
  // #endregion Delete Transaction
}
