import { Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import { PosService } from './pos.service';
import { SalesService } from '../sales/sales.service';
import { CreateSaleDto } from '../sales/dto/sale.dto';
import { CreateHeldBillDto, PosCalculateDto } from './dto/pos.dto';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('pos')
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly sales: SalesService,
  ) {}

  @Get('status')
  getStatus(@Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return { success: true, data: this.pos.getIntegrationStatus() };
  }

  @Get('catalog')
  async searchCatalog(
    @Query('search') search: string | undefined,
    @Query('categoryId') categoryId: string | undefined,
    @Query('limit') limit: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'pos.access');
    assertPermission(req.user, 'pos.manual_add');
    return {
      success: true,
      data: await this.pos.searchCatalog({
        search,
        categoryId,
        limit: limit ? Number(limit) : undefined,
      }),
    };
  }

  @Get('barcode/:code')
  async resolveBarcode(@Param('code') code: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return { success: true, data: await this.pos.resolveBarcode(code) };
  }

  @Post('calculate')
  async calculate(@Body() dto: PosCalculateDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return { success: true, data: await this.pos.calculateCart(dto, req.user) };
  }

  @Post('checkout')
  async checkout(@Body() dto: CreateSaleDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return {
      success: true,
      data: await this.sales.createSale(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get('held-bills')
  async listHeldBills(@Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return { success: true, data: await this.pos.listHeldBills() };
  }

  @Post('held-bills')
  async createHeldBill(@Body() dto: CreateHeldBillDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return {
      success: true,
      data: await this.pos.createHeldBill(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Post('held-bills/:id/resume')
  async resumeHeldBill(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return {
      success: true,
      data: await this.pos.resumeHeldBill(id, req.user, extractCorrelationId(req)),
    };
  }

  @Delete('held-bills/:id')
  async discardHeldBill(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return {
      success: true,
      data: await this.pos.discardHeldBill(id, req.user, extractCorrelationId(req)),
    };
  }
}
