import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import {
  CreateExpenseDto,
  ExpenseQueryDto,
  ExpenseStatusDto,
  UpdateExpenseDto,
} from './dto/expense.dto';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('categories')
  async categories(@Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'expenses.view');
    return { success: true, data: await this.expenses.listCategories() };
  }

  @Post()
  async create(@Body() dto: CreateExpenseDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'expenses.manage');
    return {
      success: true,
      data: await this.expenses.create(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get()
  async list(@Query() query: ExpenseQueryDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'expenses.view');
    return { success: true, data: await this.expenses.list(query) };
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'expenses.view');
    return { success: true, data: await this.expenses.findOne(id) };
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'expenses.manage');
    return {
      success: true,
      data: await this.expenses.update(id, dto, req.user, extractCorrelationId(req)),
    };
  }

  @Patch(':id/status')
  async setStatus(
    @Param('id') id: string,
    @Body() dto: ExpenseStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'expenses.manage');
    return {
      success: true,
      data: await this.expenses.setStatus(id, dto.status, req.user, extractCorrelationId(req)),
    };
  }
}
