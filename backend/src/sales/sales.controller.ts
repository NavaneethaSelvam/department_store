import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { SalesService } from './sales.service';
import { PaymentsService } from '../payments/payments.service';
import { CancelSaleDto, CreateSaleDto, SaleQueryDto } from './dto/sale.dto';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('sales')
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly payments: PaymentsService,
  ) {}

  @Post()
  async create(@Body() dto: CreateSaleDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'pos.access');
    return {
      success: true,
      data: await this.sales.createSale(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get()
  async list(@Query() query: SaleQueryDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'invoices.view');
    return { success: true, data: await this.sales.listSales(query, req.user) };
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'invoices.view');
    return { success: true, data: await this.sales.findOne(id, req.user) };
  }

  @Get(':id/invoice')
  async getInvoice(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'invoices.view');
    return { success: true, data: await this.sales.getInvoice(id, req.user) };
  }

  @Get(':id/payments')
  async getPayments(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'invoices.view');
    await this.sales.findOne(id, req.user);
    return { success: true, data: await this.payments.findBySale(id) };
  }

  @Get(':id/print')
  async print(
    @Param('id') id: string,
    @Query('format') format: string | undefined,
    @Query('reprint') reprint: string | undefined,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'invoices.view');
    const result = await this.sales.printInvoice(
      id,
      { format, reprint: reprint === 'true' || reprint === '1' },
      req.user,
      extractCorrelationId(req),
    );
    if (result.format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.send(result.pdfBuffer);
      return;
    }
    return { success: true, data: result };
  }

  @Post(':id/cancel')
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelSaleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (
      !req.user?.permissions?.includes('invoices.cancel') &&
      !req.user?.permissions?.includes('pos.cancel_bill')
    ) {
      assertPermission(req.user, 'invoices.cancel');
    }
    return {
      success: true,
      data: await this.sales.cancelSale(id, dto.reason, req.user, extractCorrelationId(req)),
    };
  }
}
