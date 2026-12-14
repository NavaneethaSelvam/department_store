import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { fromPaise, toPaise } from '../common/money.util';
import {
  INVENTORY_PORT,
  PRODUCT_CATALOG_PORT,
} from '../integration/member1/member1.ports';
import type {
  InventoryPort,
  ProductCatalogPort,
} from '../integration/member1/member1.ports';
import { GstService } from '../gst/gst.service';
import { SettingsService } from '../settings/settings.service';

export interface ReportFilter {
  fromDate?: string;
  toDate?: string;
  search?: string;
  paymentMethod?: string;
  customerId?: string;
  category?: string;
  page?: number;
  limit?: number;
}

const STORE_TZ = 'Asia/Kolkata';

@Injectable()
export class ReportsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gstService: GstService,
    private readonly settingsService: SettingsService,
    @Inject(PRODUCT_CATALOG_PORT) private readonly productCatalog: ProductCatalogPort,
    @Inject(INVENTORY_PORT) private readonly inventory: InventoryPort,
  ) {}

  private paginate(filter: ReportFilter) {
    const page = Math.max(1, Number(filter.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(filter.limit ?? 50)));
    return { page, limit, offset: (page - 1) * limit };
  }

  private buildDateWhere(
    colExpr: string,
    filter: ReportFilter,
    values: unknown[],
    where: string[],
  ) {
    if (filter.fromDate) {
      values.push(filter.fromDate);
      where.push(`${colExpr} >= $${values.length}::date`);
    }
    if (filter.toDate) {
      values.push(filter.toDate);
      where.push(`${colExpr} <= $${values.length}::date`);
    }
  }

  toCsv(columns: string[], rows: Array<Record<string, unknown>>): string {
    const escape = (val: unknown) => {
      const str = val === null || val === undefined ? '' : String(val);
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const header = columns.map(escape).join(',');
    const body = rows.map((row) => columns.map((col) => escape(row[col])).join(',')).join('\n');
    return `${header}\n${body}\n`;
  }

  async dailySales(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [`s.status <> 'CANCELLED'`];
    this.buildDateWhere(`(s.created_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.paymentMethod && filter.paymentMethod !== 'ALL') {
      values.push(filter.paymentMethod);
      where.push(`s.payment_method = $${values.length}`);
    }
    if (filter.customerId) {
      values.push(filter.customerId);
      where.push(`s.customer_id = $${values.length}`);
    }
    const clause = `WHERE ${where.join(' AND ')}`;

    const allRows = await this.dataSource.query(
      `SELECT
         to_char((s.created_at AT TIME ZONE '${STORE_TZ}')::date, 'YYYY-MM-DD') AS date,
         COUNT(*)::int AS invoices,
         COALESCE(SUM(s.total_discount), 0)::text AS discounts,
         COALESCE(SUM(s.taxable_total), 0)::text AS taxable,
         COALESCE(SUM(s.gst_total), 0)::text AS gst,
         COALESCE(SUM(s.grand_total), 0)::text AS total
       FROM sales s ${clause}
       GROUP BY (s.created_at AT TIME ZONE '${STORE_TZ}')::date
       ORDER BY date DESC`,
      values,
    );

    const mapped = allRows.map((r: Record<string, any>) => ({
      date: r.date,
      invoices: Number(r.invoices),
      discounts: fromPaise(toPaise(String(r.discounts))),
      taxable: fromPaise(toPaise(String(r.taxable))),
      gst: fromPaise(toPaise(String(r.gst))),
      total: fromPaise(toPaise(String(r.total))),
    }));

    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalInvoices: mapped.reduce((s: number, r: any) => s + r.invoices, 0),
      totalDiscounts: this.sumField(mapped, 'discounts'),
      totalTaxable: this.sumField(mapped, 'taxable'),
      totalGst: this.sumField(mapped, 'gst'),
      totalSales: this.sumField(mapped, 'total'),
    });
  }

  async dateRangeSales(filter: ReportFilter) {
    return this.dailySales(filter);
  }

  async invoiceReport(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [];
    this.buildDateWhere(`(s.created_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.customerId) {
      values.push(filter.customerId);
      where.push(`s.customer_id = $${values.length}`);
    }
    if (filter.paymentMethod && filter.paymentMethod !== 'ALL') {
      values.push(filter.paymentMethod);
      where.push(`s.payment_method = $${values.length}`);
    }
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(s.invoice_number) LIKE $${values.length} OR LOWER(s.customer_name) LIKE $${values.length} OR LOWER(s.cashier_name) LIKE $${values.length})`,
      );
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.dataSource.query(
      `SELECT s.id, s.invoice_number, s.created_at, s.customer_name, s.customer_gstin,
              s.cashier_name, s.payment_method, s.payment_status, s.status,
              s.total_discount, s.taxable_total, s.gst_total, s.grand_total
       FROM sales s ${clause}
       ORDER BY s.created_at DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      id: String(r.id),
      invoiceNumber: r.invoice_number,
      date: new Date(r.created_at).toISOString(),
      customerName: r.customer_name,
      customerGstin: r.customer_gstin ?? '',
      cashierName: r.cashier_name,
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status,
      status: r.status,
      discounts: Number(r.total_discount),
      taxable: Number(r.taxable_total),
      gst: Number(r.gst_total),
      total: Number(r.grand_total),
    }));

    const nonCancelled = mapped.filter((r: any) => r.status !== 'CANCELLED');
    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalInvoices: nonCancelled.length,
      totalDiscounts: this.sumField(nonCancelled, 'discounts'),
      totalTaxable: this.sumField(nonCancelled, 'taxable'),
      totalGst: this.sumField(nonCancelled, 'gst'),
      totalSales: this.sumField(nonCancelled, 'total'),
    });
  }

  async customerWiseSales(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [`s.status <> 'CANCELLED'`];
    this.buildDateWhere(`(s.created_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(s.customer_name) LIKE $${values.length} OR LOWER(COALESCE(s.customer_mobile, '')) LIKE $${values.length})`,
      );
    }
    const clause = `WHERE ${where.join(' AND ')}`;

    const rows = await this.dataSource.query(
      `SELECT
         COALESCE(s.customer_id, 'WALK_IN') AS customer_id,
         MAX(s.customer_name) AS customer_name,
         MAX(s.customer_mobile) AS customer_mobile,
         COUNT(*)::int AS invoices,
         COALESCE(SUM(s.total_discount), 0)::text AS discounts,
         COALESCE(SUM(s.taxable_total), 0)::text AS taxable,
         COALESCE(SUM(s.gst_total), 0)::text AS gst,
         COALESCE(SUM(s.grand_total), 0)::text AS total,
         COALESCE(SUM(s.credit_amount), 0)::text AS credit_due
       FROM sales s ${clause}
       GROUP BY COALESCE(s.customer_id, 'WALK_IN')
       ORDER BY SUM(s.grand_total) DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerMobile: r.customer_mobile ?? '',
      invoices: Number(r.invoices),
      discounts: fromPaise(toPaise(String(r.discounts))),
      taxable: fromPaise(toPaise(String(r.taxable))),
      gst: fromPaise(toPaise(String(r.gst))),
      total: fromPaise(toPaise(String(r.total))),
      creditDue: fromPaise(toPaise(String(r.credit_due))),
    }));

    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalCustomers: mapped.length,
      totalInvoices: mapped.reduce((s: number, r: any) => s + r.invoices, 0),
      totalSales: this.sumField(mapped, 'total'),
      totalCreditDue: this.sumField(mapped, 'creditDue'),
    });
  }

  async paymentMethodReport(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [`p.status <> 'REVERSED'`, `p.payment_type IN ('SALE_PAYMENT', 'CUSTOMER_CREDIT')`];
    this.buildDateWhere(`(p.paid_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.paymentMethod && filter.paymentMethod !== 'ALL') {
      values.push(filter.paymentMethod);
      where.push(`p.method = $${values.length}`);
    }
    const clause = `WHERE ${where.join(' AND ')}`;

    const rows = await this.dataSource.query(
      `SELECT
         p.method,
         COUNT(*)::int AS transactions,
         COALESCE(SUM(CASE WHEN p.payment_type = 'SALE_PAYMENT' THEN p.amount ELSE 0 END), 0)::text AS sale_collections,
         COALESCE(SUM(CASE WHEN p.payment_type = 'CUSTOMER_CREDIT' THEN p.amount ELSE 0 END), 0)::text AS credit_collections,
         COALESCE(SUM(p.amount), 0)::text AS total_collected
       FROM payments p ${clause}
       GROUP BY p.method
       ORDER BY SUM(p.amount) DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      method: r.method,
      transactions: Number(r.transactions),
      saleCollections: fromPaise(toPaise(String(r.sale_collections))),
      creditCollections: fromPaise(toPaise(String(r.credit_collections))),
      totalCollected: fromPaise(toPaise(String(r.total_collected))),
    }));

    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalTransactions: mapped.reduce((s: number, r: any) => s + r.transactions, 0),
      totalCollected: this.sumField(mapped, 'totalCollected'),
    });
  }

  async productWiseSales(filter: ReportFilter, topOnly = false) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [`s.status <> 'CANCELLED'`];
    this.buildDateWhere(`(s.created_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(si.product_name) LIKE $${values.length} OR LOWER(si.sku) LIKE $${values.length})`,
      );
    }
    const clause = `WHERE ${where.join(' AND ')}`;

    const rows = await this.dataSource.query(
      `SELECT
         si.sellable_key,
         MAX(si.product_id) AS product_id,
         MAX(si.product_name) AS product_name,
         MAX(si.sku) AS sku,
         MAX(si.hsn_code) AS hsn_code,
         COALESCE(SUM(si.quantity), 0)::numeric AS sold_qty,
         COALESCE(SUM(si.returned_qty), 0)::numeric AS returned_qty,
         COALESCE(SUM(si.quantity - si.returned_qty), 0)::numeric AS net_qty,
         COALESCE(SUM(si.item_discount_amount + si.bill_discount_share), 0)::text AS discounts,
         COALESCE(SUM(si.taxable_amount), 0)::text AS taxable,
         COALESCE(SUM(si.cgst_amount + si.sgst_amount + si.igst_amount), 0)::text AS gst,
         COALESCE(SUM(si.line_total), 0)::text AS total
       FROM sales_items si
       INNER JOIN sales s ON s.id = si.sale_id
       ${clause}
       GROUP BY si.sellable_key
       ORDER BY SUM(si.line_total) DESC
       ${topOnly ? 'LIMIT 10' : ''}`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      sellableKey: r.sellable_key,
      productId: r.product_id,
      productName: r.product_name,
      sku: r.sku,
      hsnCode: r.hsn_code,
      soldQty: Number(r.sold_qty),
      returnedQty: Number(r.returned_qty),
      netQty: Number(r.net_qty),
      discounts: fromPaise(toPaise(String(r.discounts))),
      taxable: fromPaise(toPaise(String(r.taxable))),
      gst: fromPaise(toPaise(String(r.gst))),
      total: fromPaise(toPaise(String(r.total))),
    }));

    return {
      ...this.buildPaginatedResult(mapped, page, limit, offset, {
        totalUnitsSold: mapped.reduce((s: number, r: any) => s + r.netQty, 0),
        totalRevenue: this.sumField(mapped, 'total'),
      }),
      productCatalogIntegrationPending: !this.productCatalog.isAvailable(),
      integrationNote: !this.productCatalog.isAvailable()
        ? 'Live Member 1 product/category enrichment is pending; rows reflect posted sales item snapshots.'
        : undefined,
    };
  }

  async returnReport(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [];
    this.buildDateWhere('r.return_date', filter, values, where);
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(r.return_number) LIKE $${values.length} OR LOWER(r.invoice_number) LIKE $${values.length} OR LOWER(r.customer_name) LIKE $${values.length})`,
      );
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.dataSource.query(
      `SELECT r.*,
              (SELECT COALESCE(SUM(sri.quantity), 0) FROM sales_return_items sri WHERE sri.return_id = r.id) AS total_qty
       FROM returns r ${clause}
       ORDER BY r.created_at DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      id: String(r.id),
      returnNumber: r.return_number,
      invoiceNumber: r.invoice_number,
      customerName: r.customer_name,
      returnDate: typeof r.return_date === 'string' ? r.return_date.slice(0, 10) : new Date(r.return_date).toISOString().slice(0, 10),
      reason: r.reason,
      quantity: Number(r.total_qty),
      status: r.status,
      taxableRefund: Number(r.taxable_refund_total),
      totalRefundAmount: Number(r.total_refund_amount),
    }));

    const active = mapped.filter((r: any) => r.status !== 'REJECTED');
    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalReturns: active.length,
      totalRefundAmount: this.sumField(active, 'totalRefundAmount'),
    });
  }

  async refundReport(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [];
    this.buildDateWhere(`(rr.refunded_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.paymentMethod && filter.paymentMethod !== 'ALL') {
      values.push(filter.paymentMethod);
      where.push(`rr.refund_method = $${values.length}`);
    }
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(r.return_number) LIKE $${values.length} OR LOWER(r.invoice_number) LIKE $${values.length} OR LOWER(COALESCE(rr.reference_number, '')) LIKE $${values.length})`,
      );
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.dataSource.query(
      `SELECT rr.*, r.return_number, r.invoice_number, r.customer_name
       FROM return_refunds rr
       INNER JOIN returns r ON r.id = rr.return_id
       ${clause}
       ORDER BY rr.refunded_at DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      id: String(r.id),
      returnNumber: r.return_number,
      invoiceNumber: r.invoice_number,
      customerName: r.customer_name,
      refundMethod: r.refund_method,
      referenceNumber: r.reference_number ?? '',
      amount: Number(r.amount),
      refundedBy: r.refunded_by_name,
      refundedAt: new Date(r.refunded_at).toISOString(),
    }));

    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalRefunds: mapped.length,
      totalRefundAmount: this.sumField(mapped, 'amount'),
    });
  }

  async expenseReport(filter: ReportFilter) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [];
    const where: string[] = [`e.status <> 'REJECTED'`];
    this.buildDateWhere('e.expense_date', filter, values, where);
    if (filter.category && filter.category !== 'ALL') {
      values.push(filter.category);
      where.push(`LOWER(e.category_name) = LOWER($${values.length})`);
    }
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(e.description) LIKE $${values.length} OR LOWER(e.category_name) LIKE $${values.length})`,
      );
    }
    const clause = `WHERE ${where.join(' AND ')}`;

    const rows = await this.dataSource.query(
      `SELECT e.* FROM expenses e ${clause} ORDER BY e.expense_date DESC, e.created_at DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      id: String(r.id),
      date: typeof r.expense_date === 'string' ? r.expense_date.slice(0, 10) : new Date(r.expense_date).toISOString().slice(0, 10),
      category: r.category_name,
      description: r.description,
      paymentMethod: r.payment_method,
      referenceNumber: r.reference_number ?? '',
      status: r.status,
      amount: Number(r.amount),
      recordedBy: r.recorded_by_name,
    }));

    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalEntries: mapped.length,
      totalAmount: this.sumField(mapped, 'amount'),
    });
  }

  async gstReport(filter: ReportFilter) {
    return this.gstService.getSummary({ fromDate: filter.fromDate, toDate: filter.toDate });
  }

  async collectionReport(filter: ReportFilter, methods: string[]) {
    const { page, limit, offset } = this.paginate(filter);
    const values: unknown[] = [methods];
    const where: string[] = [
      `p.status <> 'REVERSED'`,
      `p.payment_type IN ('SALE_PAYMENT', 'CUSTOMER_CREDIT')`,
      `p.method = ANY($1::varchar[])`,
    ];
    this.buildDateWhere(`(p.paid_at AT TIME ZONE '${STORE_TZ}')::date`, filter, values, where);
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.receipt_number) LIKE $${values.length} OR LOWER(COALESCE(p.reference_number, '')) LIKE $${values.length} OR LOWER(COALESCE(s.invoice_number, '')) LIKE $${values.length})`,
      );
    }
    const clause = `WHERE ${where.join(' AND ')}`;

    const rows = await this.dataSource.query(
      `SELECT p.id, p.receipt_number, p.payment_type, p.method, p.amount,
              p.reference_number, p.gateway_verified, p.paid_at, p.recorded_by_name,
              s.invoice_number, c.name AS customer_name
       FROM payments p
       LEFT JOIN sales s ON s.id = p.sale_id
       LEFT JOIN customers c ON c.id = p.customer_id
       ${clause}
       ORDER BY p.paid_at DESC`,
      values,
    );

    const mapped = rows.map((r: Record<string, any>) => ({
      id: String(r.id),
      receiptNumber: r.receipt_number,
      paymentType: r.payment_type,
      method: r.method,
      invoiceNumber: r.invoice_number ?? '',
      customerName: r.customer_name ?? 'Walk-in Customer',
      referenceNumber: r.reference_number ?? '',
      gatewayVerified: Boolean(r.gateway_verified),
      amount: Number(r.amount),
      recordedBy: r.recorded_by_name,
      paidAt: new Date(r.paid_at).toISOString(),
    }));

    return this.buildPaginatedResult(mapped, page, limit, offset, {
      totalTransactions: mapped.length,
      totalCollected: this.sumField(mapped, 'amount'),
    });
  }

  async salesSummary(filter: ReportFilter) {
    const net = await this.netSalesReport(filter);
    return net;
  }

  async netSalesReport(filter: ReportFilter) {
    const store = await this.settingsService.getSettings();
    const sValues: unknown[] = [];
    const sWhere: string[] = [`status <> 'CANCELLED'`];
    this.buildDateWhere(`(created_at AT TIME ZONE '${STORE_TZ}')::date`, filter, sValues, sWhere);

    const rValues: unknown[] = [];
    const rWhere: string[] = [`status IN ('APPROVED', 'REFUNDED')`];
    this.buildDateWhere('return_date', filter, rValues, rWhere);

    const eValues: unknown[] = [];
    const eWhere: string[] = [`status IN ('APPROVED', 'POSTED')`];
    this.buildDateWhere('expense_date', filter, eValues, eWhere);

    const pValues: unknown[] = [];
    const pWhere: string[] = [`status = 'RECEIVED'`];
    this.buildDateWhere('purchase_date', filter, pValues, pWhere);

    const [saleRows, returnRows, expenseRows, purchaseRows, supplierPayableRows, custCreditRows, paySummary] = await Promise.all([
      this.dataSource.query(
        `SELECT
           COUNT(*)::int AS invoice_count,
           COALESCE(SUM(gross_subtotal), 0)::text AS gross_subtotal,
           COALESCE(SUM(total_discount), 0)::text AS total_discount,
           COALESCE(SUM(taxable_total), 0)::text AS taxable_total,
           COALESCE(SUM(gst_total), 0)::text AS gst_total,
           COALESCE(SUM(grand_total), 0)::text AS grand_total
         FROM sales WHERE ${sWhere.join(' AND ')}`,
        sValues,
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*)::int AS return_count,
           COALESCE(SUM(taxable_refund_total), 0)::text AS taxable_refund,
           COALESCE(SUM(total_refund_amount), 0)::text AS total_refund
         FROM returns WHERE ${rWhere.join(' AND ')}`,
        rValues,
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*)::int AS expense_count,
           COALESCE(SUM(amount), 0)::text AS total_expenses
         FROM expenses WHERE ${eWhere.join(' AND ')}`,
        eValues,
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*)::int AS purchase_count,
           COALESCE(SUM(grand_total), 0)::text AS total_purchases,
           COALESCE(SUM(paid_amount), 0)::text AS total_paid
         FROM purchases WHERE ${pWhere.join(' AND ')}`,
        pValues,
      ),
      this.dataSource.query(
        `SELECT COALESCE(SUM(outstanding_balance), 0)::text AS supplier_payables FROM suppliers`,
      ),
      this.dataSource.query(
        `SELECT COALESCE(SUM(outstanding_balance), 0)::text AS customer_credit_outstanding FROM customers`,
      ),
      this.paymentMethodReport(filter),
    ]);

    const s = saleRows[0] ?? {};
    const r = returnRows[0] ?? {};
    const e = expenseRows[0] ?? {};
    const p = purchaseRows[0] ?? {};

    const grossSalesPaise = toPaise(String(s.grand_total ?? '0'));
    const totalReturnsPaise = toPaise(String(r.total_refund ?? '0'));
    const netSalesPaise = Math.max(0, grossSalesPaise - totalReturnsPaise);
    const totalDiscountsPaise = toPaise(String(s.total_discount ?? '0'));
    const totalExpensesPaise = toPaise(String(e.total_expenses ?? '0'));
    const totalPurchasesPaise = toPaise(String(p.total_purchases ?? '0'));
    const taxableSalesPaise = toPaise(String(s.taxable_total ?? '0'));
    const taxableRefundPaise = toPaise(String(r.taxable_refund ?? '0'));
    const netTaxableRevenuePaise = Math.max(0, taxableSalesPaise - taxableRefundPaise);

    // COGS from sales_items purchase_price snapshots
    const cogsRows = await this.dataSource.query(
      `SELECT COALESCE(SUM((si.quantity - si.returned_qty) * si.purchase_price), 0)::text AS cogs
       FROM sales_items si
       INNER JOIN sales sal ON sal.id = si.sale_id
       WHERE sal.${sWhere.join(' AND sal.')}`,
      sValues,
    );
    const cogsPaise = toPaise(String(cogsRows[0]?.cogs ?? '0'));
    const grossProfitEstimatePaise = netTaxableRevenuePaise - cogsPaise;
    const netOperatingProfitPaise = grossProfitEstimatePaise - totalExpensesPaise;

    return {
      costValuationMethod: store.costValuationMethod,
      invoiceCount: Number(s.invoice_count ?? 0),
      returnCount: Number(r.return_count ?? 0),
      expenseCount: Number(e.expense_count ?? 0),
      purchaseCount: Number(p.purchase_count ?? 0),
      grossSubtotal: fromPaise(toPaise(String(s.gross_subtotal ?? '0'))),
      grossSales: fromPaise(grossSalesPaise),
      totalReturns: fromPaise(totalReturnsPaise),
      netSales: fromPaise(netSalesPaise),
      totalDiscounts: fromPaise(totalDiscountsPaise),
      taxableTotal: fromPaise(taxableSalesPaise),
      gstTotal: fromPaise(toPaise(String(s.gst_total ?? '0'))),
      totalExpenses: fromPaise(totalExpensesPaise),
      totalPurchases: fromPaise(totalPurchasesPaise),
      totalPurchasePaid: fromPaise(toPaise(String(p.total_paid ?? '0'))),
      outstandingSupplierPayables: fromPaise(toPaise(String(supplierPayableRows[0]?.supplier_payables ?? '0'))),
      cogs: fromPaise(cogsPaise),
      grossProfitEstimate: fromPaise(grossProfitEstimatePaise),
      netOperatingProfit: fromPaise(netOperatingProfitPaise),
      customerCreditOutstanding: fromPaise(toPaise(String(custCreditRows[0]?.customer_credit_outstanding ?? '0'))),
      paymentRows: paySummary.items,
      purchaseIntegrationPending: !this.inventory.isAvailable(),
    };
  }

  async purchaseReport(filter: ReportFilter & { tab?: string }) {
    const { page, limit, offset } = this.paginate(filter);
    const tab = (filter.tab ?? 'daily').toLowerCase();
    const values: unknown[] = [];
    const where: string[] = [`p.status <> 'CANCELLED'`];
    this.buildDateWhere('p.purchase_date', filter, values, where);
    if (filter.search?.trim()) {
      values.push(`%${filter.search.trim()}%`);
      where.push(`(p.purchase_number ILIKE $${values.length} OR p.supplier_invoice_number ILIKE $${values.length} OR sup.name ILIKE $${values.length})`);
    }
    const whereClause = `WHERE ${where.join(' AND ')}`;

    const [summaryRows, supRows] = await Promise.all([
      this.dataSource.query(
        `SELECT
           COUNT(*)::int AS purchase_count,
           COALESCE(SUM(p.subtotal), 0)::text AS subtotal,
           COALESCE(SUM(p.gst_total), 0)::text AS gst_total,
           COALESCE(SUM(p.grand_total), 0)::text AS grand_total,
           COALESCE(SUM(p.paid_amount), 0)::text AS paid_amount
         FROM purchases p
         LEFT JOIN suppliers sup ON sup.id = p.supplier_id
         ${whereClause}`,
        values,
      ),
      this.dataSource.query(
        `SELECT COALESCE(SUM(outstanding_balance), 0)::text AS outstanding_payables FROM suppliers`,
      ),
    ]);

    const s = summaryRows[0] ?? {};
    const grandPaise = toPaise(String(s.grand_total ?? '0'));
    const paidPaise = toPaise(String(s.paid_amount ?? '0'));
    const summary = {
      purchaseCount: Number(s.purchase_count ?? 0),
      subtotal: fromPaise(toPaise(String(s.subtotal ?? '0'))),
      gstTotal: fromPaise(toPaise(String(s.gst_total ?? '0'))),
      totalPurchases: fromPaise(grandPaise),
      paidAmount: fromPaise(paidPaise),
      pendingAmount: fromPaise(Math.max(0, grandPaise - paidPaise)),
      supplierPayables: fromPaise(toPaise(String(supRows[0]?.outstanding_payables ?? '0'))),
    };

    if (tab === 'monthly') {
      const rows = await this.dataSource.query(
        `SELECT
           TO_CHAR(p.purchase_date, 'YYYY-MM') AS month,
           COUNT(*)::int AS purchase_count,
           COALESCE(SUM(p.subtotal), 0)::text AS subtotal,
           COALESCE(SUM(p.gst_total), 0)::text AS gst_total,
           COALESCE(SUM(p.grand_total), 0)::text AS total_amount,
           COALESCE(SUM(p.paid_amount), 0)::text AS paid_amount
         FROM purchases p
         LEFT JOIN suppliers sup ON sup.id = p.supplier_id
         ${whereClause}
         GROUP BY TO_CHAR(p.purchase_date, 'YYYY-MM')
         ORDER BY month DESC`,
        values,
      );
      const items = rows.map((row: Record<string, any>) => {
        const total = toPaise(String(row.total_amount ?? '0'));
        const paid = toPaise(String(row.paid_amount ?? '0'));
        return {
          month: row.month,
          purchaseCount: Number(row.purchase_count),
          subtotal: fromPaise(toPaise(String(row.subtotal ?? '0'))),
          gstTotal: fromPaise(toPaise(String(row.gst_total ?? '0'))),
          totalAmount: fromPaise(total),
          paidAmount: fromPaise(paid),
          pendingAmount: fromPaise(Math.max(0, total - paid)),
        };
      });
      return this.buildPaginatedResult(items, page, limit, offset, summary);
    }

    if (tab === 'supplier') {
      const rows = await this.dataSource.query(
        `SELECT
           sup.id AS supplier_id,
           COALESCE(sup.name, 'Unknown Supplier') AS supplier_name,
           COALESCE(sup.mobile, '') AS mobile,
           COUNT(p.id)::int AS purchase_count,
           COALESCE(SUM(p.grand_total), 0)::text AS total_amount,
           COALESCE(SUM(p.paid_amount), 0)::text AS paid_amount,
           COALESCE(sup.outstanding_balance, 0)::text AS outstanding_balance
         FROM purchases p
         LEFT JOIN suppliers sup ON sup.id = p.supplier_id
         ${whereClause}
         GROUP BY sup.id, sup.name, sup.mobile, sup.outstanding_balance
         ORDER BY SUM(p.grand_total) DESC`,
        values,
      );
      const items = rows.map((row: Record<string, any>) => ({
        supplierId: row.supplier_id,
        supplierName: row.supplier_name,
        mobile: row.mobile,
        purchaseCount: Number(row.purchase_count),
        totalAmount: fromPaise(toPaise(String(row.total_amount ?? '0'))),
        paidAmount: fromPaise(toPaise(String(row.paid_amount ?? '0'))),
        outstandingBalance: fromPaise(toPaise(String(row.outstanding_balance ?? '0'))),
      }));
      return this.buildPaginatedResult(items, page, limit, offset, summary);
    }

    if (tab === 'product') {
      const rows = await this.dataSource.query(
        `SELECT
           pi.sellable_key,
           MAX(pr.name) AS product_name,
           MAX(COALESCE(pv.sku, pr.sku)) AS sku,
           COALESCE(SUM(pi.quantity), 0)::numeric AS total_qty,
           COALESCE(AVG(pi.purchase_price), 0)::text AS avg_cost,
           COALESCE(SUM(pi.line_total), 0)::text AS total_cost
         FROM purchase_items pi
         INNER JOIN purchases p ON p.id = pi.purchase_id
         LEFT JOIN suppliers sup ON sup.id = p.supplier_id
         LEFT JOIN products pr ON pr.id = pi.product_id
         LEFT JOIN product_variants pv ON pv.id = pi.variant_id
         ${whereClause}
         GROUP BY pi.sellable_key
         ORDER BY SUM(pi.line_total) DESC`,
        values,
      );
      const items = rows.map((row: Record<string, any>) => ({
        sellableKey: row.sellable_key,
        productName: row.product_name ?? row.sellable_key,
        sku: row.sku ?? '',
        totalQty: Number(row.total_qty),
        avgCost: fromPaise(toPaise(String(row.avg_cost ?? '0'))),
        totalCost: fromPaise(toPaise(String(row.total_cost ?? '0'))),
      }));
      return this.buildPaginatedResult(items, page, limit, offset, summary);
    }

    // Default 'daily' - individual purchase bills ordered by date descending
    const rows = await this.dataSource.query(
      `SELECT
         p.id,
         p.purchase_number,
         p.supplier_invoice_number,
         p.purchase_date::text AS purchase_date,
         COALESCE(sup.name, 'Unknown Supplier') AS supplier_name,
         p.subtotal::text AS subtotal,
         p.gst_total::text AS gst_total,
         p.grand_total::text AS grand_total,
         p.paid_amount::text AS paid_amount,
         p.payment_status,
         p.status
       FROM purchases p
       LEFT JOIN suppliers sup ON sup.id = p.supplier_id
       ${whereClause}
       ORDER BY p.purchase_date DESC, p.created_at DESC`,
      values,
    );
    const items = rows.map((row: Record<string, any>) => {
      const total = toPaise(String(row.grand_total ?? '0'));
      const paid = toPaise(String(row.paid_amount ?? '0'));
      return {
        id: row.id,
        purchaseNumber: row.purchase_number,
        supplierInvoiceNumber: row.supplier_invoice_number,
        purchaseDate: row.purchase_date,
        supplierName: row.supplier_name,
        subtotal: fromPaise(toPaise(String(row.subtotal ?? '0'))),
        gstTotal: fromPaise(toPaise(String(row.gst_total ?? '0'))),
        grandTotal: fromPaise(total),
        paidAmount: fromPaise(paid),
        pendingAmount: fromPaise(Math.max(0, total - paid)),
        paymentStatus: row.payment_status,
        status: row.status,
      };
    });
    return this.buildPaginatedResult(items, page, limit, offset, summary);
  }

  async inventoryReport(filter: ReportFilter & { tab?: string }) {
    const { page, limit, offset } = this.paginate(filter);
    const tab = (filter.tab ?? 'current').toLowerCase();

    const stockRows = await this.dataSource.query(
      `SELECT
         inv.sellable_key,
         inv.product_id,
         inv.variant_id,
         p.name AS product_name,
         COALESCE(pv.sku, p.sku) AS sku,
         COALESCE(pv.barcode, p.barcode) AS barcode,
         COALESCE(c.name, 'Uncategorized') AS category_name,
         COALESCE(b.name, '') AS brand_name,
         p.unit,
         COALESCE(pv.purchase_price, p.purchase_price)::text AS purchase_price,
         COALESCE(pv.selling_price, p.selling_price)::text AS selling_price,
         COALESCE(pv.min_stock, p.min_stock)::numeric AS min_stock,
         inv.current_stock::numeric AS current_stock,
         inv.damaged_stock::numeric AS damaged_stock,
         inv.expired_stock::numeric AS expired_stock,
         inv.updated_at
       FROM inventory_stock inv
       INNER JOIN products p ON p.id = inv.product_id
       LEFT JOIN product_variants pv ON pv.id = inv.variant_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       WHERE p.status = 'ACTIVE' AND (pv.id IS NULL OR pv.status = 'ACTIVE')
       ORDER BY p.name ASC, sku ASC`,
    );

    let totalUnits = 0;
    let stockValueCostPaise = 0;
    let stockValueSellingPaise = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let damagedUnits = 0;
    let expiredUnits = 0;

    const allStock = stockRows.map((row: Record<string, any>) => {
      const current = Number(row.current_stock ?? 0);
      const minStock = Number(row.min_stock ?? 0);
      const damaged = Number(row.damaged_stock ?? 0);
      const expired = Number(row.expired_stock ?? 0);
      const costPaise = toPaise(String(row.purchase_price ?? '0'));
      const sellPaise = toPaise(String(row.selling_price ?? '0'));

      totalUnits += current;
      stockValueCostPaise += Math.round(costPaise * current);
      stockValueSellingPaise += Math.round(sellPaise * current);
      if (current <= 0) outOfStockCount += 1;
      else if (current <= minStock) lowStockCount += 1;
      damagedUnits += damaged;
      expiredUnits += expired;

      return {
        sellableKey: row.sellable_key,
        productId: row.product_id,
        variantId: row.variant_id,
        productName: row.product_name,
        sku: row.sku,
        barcode: row.barcode,
        categoryName: row.category_name,
        brandName: row.brand_name,
        unit: row.unit,
        purchasePrice: fromPaise(costPaise),
        sellingPrice: fromPaise(sellPaise),
        minStock,
        currentStock: current,
        damagedStock: damaged,
        expiredStock: expired,
        stockValue: fromPaise(Math.round(costPaise * current)),
      };
    });

    const summary = {
      totalSkus: allStock.length,
      totalUnits,
      stockValueCost: fromPaise(stockValueCostPaise),
      stockValueSelling: fromPaise(stockValueSellingPaise),
      lowStockCount,
      outOfStockCount,
      damagedUnits,
      expiredUnits,
    };

    if (tab === 'movements') {
      const mValues: unknown[] = [];
      const mWhere: string[] = ['1=1'];
      this.buildDateWhere(`(sm.created_at AT TIME ZONE '${STORE_TZ}')::date`, filter, mValues, mWhere);
      if (filter.search?.trim()) {
        mValues.push(`%${filter.search.trim()}%`);
        mWhere.push(`(p.name ILIKE $${mValues.length} OR sm.reference ILIKE $${mValues.length} OR sm.movement_type ILIKE $${mValues.length})`);
      }
      const movRows = await this.dataSource.query(
        `SELECT
           sm.id,
           sm.sellable_key,
           COALESCE(p.name, sm.sellable_key) AS product_name,
           COALESCE(pv.sku, p.sku, '') AS sku,
           sm.movement_type,
           sm.previous_stock::numeric AS previous_stock,
           sm.added_qty::numeric AS added_qty,
           sm.reduced_qty::numeric AS reduced_qty,
           sm.current_stock::numeric AS current_stock,
           sm.reference,
           sm.reason,
           sm.user_name,
           sm.created_at
         FROM stock_movements sm
         LEFT JOIN products p ON p.id = sm.product_id
         LEFT JOIN product_variants pv ON pv.id = sm.variant_id
         WHERE ${mWhere.join(' AND ')}
         ORDER BY sm.created_at DESC`,
        mValues,
      );
      const items = movRows.map((row: Record<string, any>) => ({
        id: row.id,
        sellableKey: row.sellable_key,
        productName: row.product_name,
        sku: row.sku,
        movementType: row.movement_type,
        previousStock: Number(row.previous_stock),
        addedQty: Number(row.added_qty),
        reducedQty: Number(row.reduced_qty),
        currentStock: Number(row.current_stock),
        reference: row.reference,
        reason: row.reason ?? '',
        userName: row.user_name ?? '',
        createdAt: row.created_at,
      }));
      return this.buildPaginatedResult(items, page, limit, offset, summary);
    }

    const q = (filter.search ?? '').trim().toLowerCase();
    const filtered = allStock.filter((row: Record<string, any>) => {
      const matchSearch =
        !q ||
        String(row.productName).toLowerCase().includes(q) ||
        String(row.sku).toLowerCase().includes(q) ||
        String(row.barcode).toLowerCase().includes(q);
      if (!matchSearch) return false;
      if (tab === 'low') return row.currentStock > 0 && row.currentStock <= row.minStock;
      if (tab === 'out') return row.currentStock <= 0;
      if (tab === 'damaged') return row.damagedStock > 0 || row.expiredStock > 0;
      return true;
    });

    return this.buildPaginatedResult(filtered, page, limit, offset, summary);
  }

  private sumField(items: Array<Record<string, any>>, field: string): number {
    const totalPaise = items.reduce((acc, row) => acc + toPaise(Number(row[field] ?? 0)), 0);
    return fromPaise(totalPaise);
  }

  private buildPaginatedResult<T extends Record<string, unknown>>(
    allItems: T[],
    page: number,
    limit: number,
    offset: number,
    summary: Record<string, unknown>,
  ) {
    return {
      items: allItems.slice(offset, offset + limit),
      allItemsCount: allItems.length,
      page,
      limit,
      total: allItems.length,
      summary,
    };
  }
}
