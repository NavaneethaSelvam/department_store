import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ReportsService, ReportFilter } from './reports.service';
import { assertPermission } from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  private extractFilter(query: Record<string, string | undefined>): ReportFilter {
    return {
      fromDate: query.fromDate,
      toDate: query.toDate,
      search: query.search,
      paymentMethod: query.paymentMethod,
      customerId: query.customerId,
      category: query.category,
      page: query.page ? Number(query.page) : undefined,
      limit: query.limit ? Number(query.limit) : undefined,
    };
  }

  private respondOrCsv(
    res: Response,
    exportFormat: string | undefined,
    filename: string,
    columns: string[],
    result: { items: Array<Record<string, unknown>> },
  ) {
    if (exportFormat === 'csv') {
      const csv = this.reports.toCsv(columns, result.items);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      res.send(csv);
      return;
    }
    return { success: true, data: result };
  }

  @Get('daily-sales')
  async dailySales(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.dailySales(this.extractFilter(q));
    return this.respondOrCsv(res, q.export, 'daily-sales-report', ['date', 'invoices', 'discounts', 'taxable', 'gst', 'total'], data);
  }

  @Get('date-range-sales')
  async dateRangeSales(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.dateRangeSales(this.extractFilter(q));
    return this.respondOrCsv(res, q.export, 'date-range-sales-report', ['date', 'invoices', 'discounts', 'taxable', 'gst', 'total'], data);
  }

  @Get('invoices')
  async invoices(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.invoiceReport(this.extractFilter(q));
    return this.respondOrCsv(
      res,
      q.export,
      'invoice-report',
      ['invoiceNumber', 'date', 'customerName', 'cashierName', 'paymentMethod', 'status', 'discounts', 'taxable', 'gst', 'total'],
      data,
    );
  }

  @Get('customer-sales')
  async customerSales(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.customerWiseSales(this.extractFilter(q));
    return this.respondOrCsv(
      res,
      q.export,
      'customer-wise-sales-report',
      ['customerName', 'customerMobile', 'invoices', 'discounts', 'taxable', 'gst', 'total', 'creditDue'],
      data,
    );
  }

  @Get('payment-methods')
  async paymentMethods(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.paymentMethodReport(this.extractFilter(q));
    return this.respondOrCsv(
      res,
      q.export,
      'payment-method-report',
      ['method', 'transactions', 'saleCollections', 'creditCollections', 'totalCollected'],
      data,
    );
  }

  @Get('product-sales')
  async productSales(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.productWiseSales(this.extractFilter(q), false);
    return this.respondOrCsv(
      res,
      q.export,
      'product-wise-sales-report',
      ['productName', 'sku', 'hsnCode', 'soldQty', 'returnedQty', 'netQty', 'discounts', 'taxable', 'gst', 'total'],
      data,
    );
  }

  @Get('top-products')
  async topProducts(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.productWiseSales(this.extractFilter(q), true);
    return this.respondOrCsv(
      res,
      q.export,
      'top-selling-products-report',
      ['productName', 'sku', 'netQty', 'taxable', 'gst', 'total'],
      data,
    );
  }

  @Get('returns')
  async returnsReport(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.user?.permissions?.includes('reports.sales') && !req.user?.permissions?.includes('returns.view')) {
      assertPermission(req.user, 'reports.sales');
    }
    const data = await this.reports.returnReport(this.extractFilter(q));
    return this.respondOrCsv(
      res,
      q.export,
      'return-report',
      ['returnNumber', 'invoiceNumber', 'customerName', 'returnDate', 'reason', 'quantity', 'status', 'totalRefundAmount'],
      data,
    );
  }

  @Get('refunds')
  async refundsReport(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.user?.permissions?.includes('reports.sales') && !req.user?.permissions?.includes('returns.view')) {
      assertPermission(req.user, 'reports.sales');
    }
    const data = await this.reports.refundReport(this.extractFilter(q));
    return this.respondOrCsv(
      res,
      q.export,
      'refund-report',
      ['returnNumber', 'invoiceNumber', 'customerName', 'refundMethod', 'referenceNumber', 'amount', 'refundedBy', 'refundedAt'],
      data,
    );
  }

  @Get('expenses')
  async expensesReport(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!req.user?.permissions?.includes('reports.financial') && !req.user?.permissions?.includes('expenses.view')) {
      assertPermission(req.user, 'reports.financial');
    }
    const data = await this.reports.expenseReport(this.extractFilter(q));
    return this.respondOrCsv(
      res,
      q.export,
      'expense-report',
      ['date', 'category', 'description', 'paymentMethod', 'referenceNumber', 'status', 'amount', 'recordedBy'],
      data,
    );
  }

  @Get('gst')
  async gstReport(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.gst');
    const summary = await this.reports.gstReport(this.extractFilter(q));
    if (q.export === 'csv') {
      const csv = this.reports.toCsv(
        ['rate', 'taxable', 'cgst', 'sgst', 'igst', 'total'],
        summary.byRate as unknown as Array<Record<string, unknown>>,
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="gst-report.csv"');
      res.send(csv);
      return;
    }
    return { success: true, data: summary };
  }

  @Get('cash-collection')
  async cashCollection(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.collectionReport(this.extractFilter(q), ['CASH']);
    return this.respondOrCsv(
      res,
      q.export,
      'cash-collection-report',
      ['receiptNumber', 'paymentType', 'invoiceNumber', 'customerName', 'amount', 'recordedBy', 'paidAt'],
      data,
    );
  }

  @Get('upi-collection')
  async upiCollection(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.sales');
    const data = await this.reports.collectionReport(this.extractFilter(q), ['UPI', 'GOOGLE_PAY', 'PHONEPE']);
    return this.respondOrCsv(
      res,
      q.export,
      'upi-collection-report',
      ['receiptNumber', 'paymentType', 'method', 'invoiceNumber', 'customerName', 'referenceNumber', 'gatewayVerified', 'amount', 'paidAt'],
      data,
    );
  }

  @Get('sales-summary')
  async salesSummary(@Query() q: Record<string, string | undefined>, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'reports.sales');
    return { success: true, data: await this.reports.salesSummary(this.extractFilter(q)) };
  }

  @Get('net-sales')
  async netSales(@Query() q: Record<string, string | undefined>, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'reports.sales');
    return { success: true, data: await this.reports.netSalesReport(this.extractFilter(q)) };
  }

  @Get('financial')
  async financial(@Query() q: Record<string, string | undefined>, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'reports.financial');
    return { success: true, data: await this.reports.netSalesReport(this.extractFilter(q)) };
  }

  @Get('purchases')
  async purchases(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.purchases');
    const tab = (q.tab ?? 'daily').toLowerCase();
    const data = await this.reports.purchaseReport({ ...this.extractFilter(q), tab });
    const colsByTab: Record<string, string[]> = {
      daily: ['purchaseNumber', 'supplierInvoiceNumber', 'purchaseDate', 'supplierName', 'subtotal', 'gstTotal', 'grandTotal', 'paidAmount', 'pendingAmount', 'paymentStatus'],
      monthly: ['month', 'purchaseCount', 'subtotal', 'gstTotal', 'totalAmount', 'paidAmount', 'pendingAmount'],
      supplier: ['supplierName', 'mobile', 'purchaseCount', 'totalAmount', 'paidAmount', 'outstandingBalance'],
      product: ['productName', 'sku', 'totalQty', 'avgCost', 'totalCost'],
    };
    return this.respondOrCsv(res, q.export, `purchase-report-${tab}`, colsByTab[tab] ?? colsByTab.daily, data);
  }

  @Get('inventory')
  async inventory(
    @Query() q: Record<string, string | undefined>,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertPermission(req.user, 'reports.inventory');
    const tab = (q.tab ?? 'current').toLowerCase();
    const data = await this.reports.inventoryReport({ ...this.extractFilter(q), tab });
    const cols =
      tab === 'movements'
        ? ['createdAt', 'productName', 'sku', 'movementType', 'previousStock', 'addedQty', 'reducedQty', 'currentStock', 'reference', 'userName']
        : ['productName', 'sku', 'barcode', 'categoryName', 'unit', 'currentStock', 'minStock', 'damagedStock', 'expiredStock', 'purchasePrice', 'sellingPrice', 'stockValue'];
    return this.respondOrCsv(res, q.export, `inventory-report-${tab}`, cols, data);
  }
}
