import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto, PaymentQueryDto } from './dto/create-payment.dto';
import { extractCorrelationId } from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import { ForbiddenException } from '@nestjs/common';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  async create(@Body() dto: CreatePaymentDto, @Req() req: AuthenticatedRequest) {
    const perms = req.user?.permissions ?? [];
    if (!perms.includes('pos.access') && !perms.includes('customers.manage')) {
      throw new ForbiddenException('Insufficient permission to record payments');
    }
    return {
      success: true,
      data: await this.payments.recordPayment(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get()
  async list(@Query() query: PaymentQueryDto, @Req() req: AuthenticatedRequest) {
    const perms = req.user?.permissions ?? [];
    if (!perms.includes('invoices.view') && !perms.includes('pos.access') && !perms.includes('reports.sales')) {
      throw new ForbiddenException('Insufficient permission to view payments');
    }
    return { success: true, data: await this.payments.list(query) };
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const perms = req.user?.permissions ?? [];
    if (!perms.includes('invoices.view') && !perms.includes('pos.access') && !perms.includes('customers.view')) {
      throw new ForbiddenException('Insufficient permission to view payment receipt');
    }
    return { success: true, data: await this.payments.findOne(id) };
  }
}
