// apps/api/src/adapters/dashboard/http/budget.controller.ts
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Req,
  UseGuards,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { BudgetService } from '@application/dashboard/services/budget.service';
import { JwtAuthGuard } from '@infrastructure/auth/guards/jwt-auth.guard';
import { Budget } from '@domain/dashboard/budget.entity';
import {
  CreateBudgetCategoryDto,
  CreateBudgetDto,
} from '@application/dashboard/dto/create-budget.dto';
import {
  UpdateBudgetCategoryDto,
  UpdateBudgetDto,
} from '@application/dashboard/dto/update-budget.dto';
import { BudgetCategory } from '@domain/dashboard/budget-category.entity';
import { ReconcileExpenseDto } from '@application/dashboard/dto/reconcile-expense.dto';
import { ContributeSavingsDto } from '@application/dashboard/dto/contribute-savings.dto';

@ApiTags('budgets')
@Controller('budgets')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class BudgetController {
  constructor(private svc: BudgetService) {}

  @Get()
  @ApiOperation({
    summary: 'List budgets for the caller or for their family panel',
  })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['personal', 'group'],
    description:
      'personal (default) lists the caller\'s own budgets; group lists the budgets a family member published.',
  })
  @ApiResponse({ status: 200, type: [Budget] })
  getAll(@Req() req, @Query('scope') scope?: string) {
    return this.svc.getBudgets(
      req.user.userId,
      scope === 'group' ? scope : 'personal',
    );
  }

  @Get('categories')
  @ApiOperation({ summary: 'Obtener categorías de presupuesto' })
  @ApiQuery({ name: 'budgetId', required: false, type: Number })
  @ApiQuery({ name: 'name', required: false, type: String })
  async getCategories(
    @Req() req,
    @Query('budgetId') budgetId?: number,
    @Query('name') name?: string,
  ) {
    return this.svc.findCategories({ userId: req.user.userId, budgetId, name });
  }

  @Get('reconciliation')
  @ApiOperation({
    summary: 'List unlinked expenses that need manual budget attribution',
  })
  @ApiResponse({ status: 200, description: 'Reconciliation queue' })
  getReconciliation(@Req() req) {
    return this.svc.getReconciliation(req.user.userId);
  }

  @Put('reconciliation/:id')
  @ApiOperation({
    summary: 'Assign an unlinked expense to a budget category',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Expense assigned' })
  reconcileExpense(
    @Param('id') id: string,
    @Body() dto: ReconcileExpenseDto,
    @Req() req,
  ) {
    return this.svc.reconcileExpense(
      req.user.userId,
      +id,
      dto.budgetCategoryId,
    );
  }

  /**
   * Declared before `@Get(':id')` on purpose: Nest registers routes in
   * declaration order, and the catch-all would read `categories` as an id.
   */
  @Get('categories/:id/contributions')
  @ApiOperation({
    summary: 'List the caller own contributions to one budget category',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Contributions, newest first' })
  getCategoryContributions(@Param('id') id: string, @Req() req) {
    return this.svc.getCategoryContributions(req.user.userId, +id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one budget by id' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: Budget })
  get(@Param('id') id: string, @Req() req) {
    return this.svc.getBudget(+id, req.user.userId);
  }

  @Get(':id/category')
  @ApiOperation({ summary: 'Get one budget category by id' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: BudgetCategory })
  getCategory(@Param('id') id: string, @Req() req) {
    return this.svc.getBudgetCategory(+id, req.user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new budget' })
  @ApiResponse({ status: 201, type: Budget })
  create(@Req() req, @Body() dto: CreateBudgetDto) {
    return this.svc.createBudget(req.user.userId, dto);
  }

  /**
   * One deposit into a savings goal: adds it to the goal and writes the
   * matching ledger row in the same DB transaction, so the two can never
   * disagree.
   */
  @Post('savings/contribute')
  @ApiOperation({ summary: 'Deposit into a savings goal (goal + transaction)' })
  @ApiResponse({ status: 201, description: 'Contribution saved' })
  contributeToSavings(@Req() req, @Body() dto: ContributeSavingsDto) {
    return this.svc.contributeToSavingsGoal(req.user.userId, dto);
  }

  @Post('category')
  @ApiOperation({ summary: 'Create a new budget category' })
  @ApiResponse({ status: 201, type: BudgetCategory })
  createCategory(@Body() dto: CreateBudgetCategoryDto, @Req() req) {
    return this.svc.createBudgetCategory({
      userId: req.user.userId,
      budgetId: dto.budgetId,
      dto,
    });
  }

  @Put()
  @ApiOperation({ summary: 'Update a budget' })
  @ApiResponse({ status: 200, type: Budget })
  update(@Req() req, @Body() dto: UpdateBudgetDto) {
    return this.svc.updateBudget(req.user.userId, dto);
  }

  @Put('category')
  @ApiOperation({ summary: 'Update a budget category' })
  @ApiResponse({ status: 200, type: BudgetCategory })
  updateCategory(@Req() req, @Body() dto: UpdateBudgetCategoryDto) {
    return this.svc.updateBudgetCategory(req.user.userId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a budget' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Deleted' })
  remove(@Param('id') id: string, @Req() req) {
    return this.svc.deleteBudget(req.user.userId, +id);
  }

  @Delete('category/:id')
  @ApiOperation({ summary: 'Delete a budget category' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Deleted' })
  removeCategory(@Param('id') id: string, @Req() req) {
    return this.svc.deleteBudgetCategory(req.user.userId, +id);
  }
}
