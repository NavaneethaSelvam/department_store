import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import { SupplierPaymentDto } from './supplier.dto';
import { SupplierPaymentsService } from './supplier-payments.service';

@Controller('suppliers')
export class SupplierPaymentsController {
  constructor(private readonly payments: SupplierPaymentsService) {}

  @Get('payments/all')
  async listAll(@Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'suppliers.view');
    return { success: true, data: await this.payments.listAll() };
  }

  @Get(':id/payments')
  async list(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'suppliers.view');
    return { success: true, data: await this.payments.list(id) };
  }

  @Post('payments')
  async create(@Body() body: SupplierPaymentDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'purchases.payment');
    return {
      success: true,
      data: await this.payments.create(body, req.user, extractCorrelationId(req)),
    };
  }
}
