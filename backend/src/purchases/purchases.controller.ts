import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import { CreatePurchaseDto, PurchaseQueryDto } from './dto/create-purchase.dto';
import { PurchasesService } from './purchases.service';

@Controller('purchases')
export class PurchasesController {
  constructor(private readonly service: PurchasesService) {}

  @Get()
  async list(@Query() q: PurchaseQueryDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'purchases.view');
    return { success: true, data: await this.service.list(q) };
  }

  @Get('next-supplier-invoice-number')
  async nextSupplierInvoiceNumber(
    @Query('purchaseDate') purchaseDate: string | undefined,
    @Req() r: AuthenticatedRequest,
  ) {
    assertPermission(r.user, 'purchases.create');
    return {
      success: true,
      data: await this.service.getNextSupplierInvoiceNumber(purchaseDate),
    };
  }

  @Get(':id')
  async find(@Param('id') id: string, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'purchases.view');
    return { success: true, data: await this.service.find(id) };
  }

  @Post()
  async create(@Body() b: CreatePurchaseDto, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'purchases.create');
    return {
      success: true,
      data: await this.service.create(b, r.user, extractCorrelationId(r)),
    };
  }

  @Post(':id/receive')
  async receive(@Param('id') id: string, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'purchases.create');
    return {
      success: true,
      data: await this.service.receive(id, r.user, extractCorrelationId(r)),
    };
  }

  @Post(':id/cancel')
  async cancel(@Param('id') id: string, @Req() r: AuthenticatedRequest) {
    assertPermission(r.user, 'purchases.create');
    return {
      success: true,
      data: await this.service.cancel(id, r.user, extractCorrelationId(r)),
    };
  }
}
