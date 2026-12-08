import { OverviewService } from '@application/dashboard/services/overview.service';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import {
  Controller,
  Get,
  ParseIntPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';

@ApiTags('Overview')
@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class OverviewController {
  constructor(private overviewSvc: OverviewService) {}

  @Get('overview')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get financial overview (balance, income, expenses)',
    description:
      'Without start/end, returns the current calendar month in the user\'s timezone. Both parameters are inclusive date-only values (YYYY-MM-DD) when supplied.',
  })
  @ApiQuery({
    name: 'start',
    required: false,
    example: '2026-12-01',
    description: 'Inclusive first day of the period (YYYY-MM-DD).',
  })
  @ApiQuery({
    name: 'end',
    required: false,
    example: '2026-12-31',
    description:
      'Inclusive last day of the period (YYYY-MM-DD). Required together with start.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        income: 1000,
        expenses: 400,
        balance: 600,
        period: '2026-12-01',
      },
    },
  })
  async getOverview(
    @Req() req,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('scope') scope?: string,
  ) {
    const { userId } = req.user;
    return this.overviewSvc.getOverview(
      userId,
      { start, end },
      scope === 'group' ? 'group' : 'personal',
    );
  }

  @Get('expense-breakdown')
  @ApiOperation({
    summary: 'Get expense breakdown by category',
    description:
      'Without start/end, uses the current calendar month in the user\'s timezone. Both parameters are inclusive date-only values when supplied.',
  })
  @ApiQuery({
    name: 'start',
    required: false,
    example: '2026-12-01',
    description: 'Inclusive first day of the period (YYYY-MM-DD).',
  })
  @ApiQuery({
    name: 'end',
    required: false,
    example: '2026-12-31',
    description:
      'Inclusive last day of the period (YYYY-MM-DD). Required together with start.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        total: 0,
        byCategory: [],
        largest: {
          name: '',
          value: 0,
        },
      },
    },
  })
  async expenseBreakdown(
    @Req() req,
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    return this.overviewSvc.getExpenseBreakdown(req.user.userId, {
      start,
      end,
    });
  }

  @Get('recent-summary')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Get a recent transactions slice alongside the dashboard-period income/expense/net aggregate',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of recent transactions to return (default 50)',
  })
  @ApiQuery({ name: 'start', required: false, example: '2026-12-01' })
  @ApiQuery({ name: 'end', required: false, example: '2026-12-31' })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['personal', 'group'],
    description:
      'personal (default) sums the caller\'s own rows; group sums the rows their family published.',
  })
  @ApiResponse({
    status: 200,
    schema: {
      example: {
        transactions: [
          {
            id: 42,
            date: '2025-05-12',
            description: 'Groceries',
            category: 'Food',
            amount: -42.3,
            status: 'Completed',
          },
        ],
        aggregate: {
          income: 1500,
          expense: 800,
          net: 700,
        },
      },
    },
  })
  async getRecentSummary(
    @Req() req,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('scope') scope?: string,
  ) {
    return this.overviewSvc.getRecentSummary(
      req.user.userId,
      limit ?? 50,
      { start, end },
      scope === 'group' ? 'group' : 'personal',
    );
  }
}
