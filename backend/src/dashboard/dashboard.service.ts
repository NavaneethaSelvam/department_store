import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { fromPaise, toPaise } from '../common/money.util';
import { INVENTORY_PORT } from '../integration/member1/member1.ports';
import type { InventoryPort } from '../integration/member1/member1.ports';

const STORE_TZ = 'Asia/Kolkata';

@Injectable()
export class DashboardService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(INVENTORY_PORT) private readonly inventory: InventoryPort,
  ) {}

  private rangePredicate(column: string, range: string, isDateCol = false): string {
    const localExpr = isDateCol ? column : `(${column} AT TIME ZONE '${STORE_TZ}')::date`;
    const todayExpr = `(now() AT TIME ZONE '${STORE_TZ}')::date`;
    if (range === 'TODAY') return `${localExpr} = ${todayExpr}`;
    if (range === '7D') return `${localExpr} >= ${todayExpr} - INTERVAL '6 days'`;
    if (range === '30D') return `${localExpr} >= ${todayExpr} - INTERVAL '29 days'`;
    return 'TRUE';
  }

  async getSummary(range = '7D') {
    const todaySalesPredicate = this.rangePredicate('created_at', 'TODAY');
    const rangeSalesPredicate = this.rangePredicate('created_at', range);
    const todayPayPredicate = this.rangePredicate('paid_at', 'TODAY');
    const rangeReturnsPredicate = this.rangePredicate('return_date', range, true);
    const todayExpPredicate = this.rangePredicate('expense_date', 'TODAY', true);
    const rangeExpPredicate = this.rangePredicate('expense_date', range, true);
    const todayPurPredicate = this.rangePredicate('purchase_date', 'TODAY', true);
    const rangePurPredicate = this.rangePredicate('purchase_date', range, true);

    const [
      todaySalesRows,
      rangeSalesRows,
      todayPaymentRows,
      rangeReturnRows,
      expRows,
      purRows,
      supRows,
      topProdRows,
      inventorySummary,
    ] = await Promise.all([
        this.dataSource.query(
          `SELECT
             COUNT(*)::int AS invoice_count,
             COALESCE(SUM(grand_total), 0)::text AS total_sales
           FROM sales
           WHERE status <> 'CANCELLED' AND ${todaySalesPredicate}`,
        ),
        this.dataSource.query(
          `SELECT
             COUNT(*)::int AS invoice_count,
             COALESCE(SUM(grand_total), 0)::text AS total_sales
           FROM sales
           WHERE status <> 'CANCELLED' AND ${rangeSalesPredicate}`,
        ),
        this.dataSource.query(
          `SELECT
             COALESCE(SUM(CASE WHEN method = 'CASH' THEN amount ELSE 0 END), 0)::text AS cash_sales,
             COALESCE(SUM(CASE WHEN method IN ('UPI','GOOGLE_PAY','PHONEPE') THEN amount ELSE 0 END), 0)::text AS upi_sales,
             COALESCE(SUM(CASE WHEN method = 'CARD' THEN amount ELSE 0 END), 0)::text AS card_sales
           FROM payments
           WHERE payment_type = 'SALE_PAYMENT' AND status <> 'REVERSED' AND ${todayPayPredicate}`,
        ),
        this.dataSource.query(
          `SELECT
             COUNT(*)::int AS return_count,
             COALESCE(SUM(total_refund_amount), 0)::text AS total_returns
           FROM returns
           WHERE status IN ('APPROVED', 'REFUNDED') AND ${rangeReturnsPredicate}`,
        ),
        this.dataSource.query(
          `SELECT
             COALESCE(SUM(CASE WHEN ${todayExpPredicate} THEN amount ELSE 0 END), 0)::text AS todays_expenses,
             COALESCE(SUM(CASE WHEN ${rangeExpPredicate} THEN amount ELSE 0 END), 0)::text AS range_expenses
           FROM expenses
           WHERE status IN ('APPROVED', 'POSTED')`,
        ),
        this.dataSource.query(
          `SELECT
             COUNT(*) FILTER (WHERE ${rangePurPredicate})::int AS purchase_count,
             COALESCE(SUM(CASE WHEN ${todayPurPredicate} THEN grand_total ELSE 0 END), 0)::text AS todays_purchases,
             COALESCE(SUM(CASE WHEN ${rangePurPredicate} THEN grand_total ELSE 0 END), 0)::text AS range_purchases
           FROM purchases
           WHERE status = 'RECEIVED'`,
        ),
        this.dataSource.query(
          `SELECT COALESCE(SUM(outstanding_balance), 0)::text AS supplier_payables
           FROM suppliers`,
        ),
        this.dataSource.query(
          `SELECT
             si.sellable_key,
             MAX(si.product_name) AS name,
             MAX(si.sku) AS sku,
             COALESCE(SUM(si.quantity - si.returned_qty), 0)::numeric AS net_qty,
             COALESCE(SUM(si.line_total), 0)::text AS revenue
           FROM sales_items si
           INNER JOIN sales s ON s.id = si.sale_id
           WHERE s.status <> 'CANCELLED' AND ${this.rangePredicate('s.created_at', range)}
           GROUP BY si.sellable_key
           HAVING COALESCE(SUM(si.quantity - si.returned_qty), 0) > 0
           ORDER BY SUM(si.line_total) DESC
           LIMIT 5`,
        ),
        this.inventory.getDashboardInventorySummary(),
      ]);

    const todaysSalesPaise = toPaise(String(todaySalesRows[0]?.total_sales ?? '0'));
    const rangeSalesPaise = toPaise(String(rangeSalesRows[0]?.total_sales ?? '0'));
    const returnsPaise = toPaise(String(rangeReturnRows[0]?.total_returns ?? '0'));

    return {
      range,
      todaysSales: fromPaise(todaysSalesPaise),
      todaysInvoices: Number(todaySalesRows[0]?.invoice_count ?? 0),
      totalInvoicesInRange: Number(rangeSalesRows[0]?.invoice_count ?? 0),
      cashSales: fromPaise(toPaise(String(todayPaymentRows[0]?.cash_sales ?? '0'))),
      upiSales: fromPaise(toPaise(String(todayPaymentRows[0]?.upi_sales ?? '0'))),
      cardSales: fromPaise(toPaise(String(todayPaymentRows[0]?.card_sales ?? '0'))),
      totalReturns: fromPaise(returnsPaise),
      returnCount: Number(rangeReturnRows[0]?.return_count ?? 0),
      todaysExpenses: fromPaise(toPaise(String(expRows[0]?.todays_expenses ?? '0'))),
      totalExpenses: fromPaise(toPaise(String(expRows[0]?.range_expenses ?? '0'))),
      grossSalesInRange: fromPaise(rangeSalesPaise),
      netSales: fromPaise(Math.max(0, rangeSalesPaise - returnsPaise)),
      purchaseSummary: {
        available: true,
        todaysPurchases: fromPaise(toPaise(String(purRows[0]?.todays_purchases ?? '0'))),
        totalPurchases: fromPaise(toPaise(String(purRows[0]?.range_purchases ?? '0'))),
        purchaseCount: Number(purRows[0]?.purchase_count ?? 0),
        outstandingSupplierPayables: fromPaise(toPaise(String(supRows[0]?.supplier_payables ?? '0'))),
      },
      topSellingProducts: topProdRows.map((row: Record<string, any>) => ({
        sellableKey: row.sellable_key,
        name: row.name,
        sku: row.sku,
        qty: Number(row.net_qty),
        revenue: fromPaise(toPaise(String(row.revenue))),
      })),
      inventorySummary,
    };
  }

  async getSalesTrend(days = 7) {
    const safeDays = Math.min(90, Math.max(1, Number(days) || 7));
    const rows = await this.dataSource.query(
      `WITH dates AS (
         SELECT generate_series(
           (now() AT TIME ZONE '${STORE_TZ}')::date - ($1::int - 1),
           (now() AT TIME ZONE '${STORE_TZ}')::date,
           INTERVAL '1 day'
         )::date AS d
       )
       SELECT
         to_char(dates.d, 'YYYY-MM-DD') AS iso_date,
         to_char(dates.d, 'DD Mon') AS label,
         COUNT(s.id)::int AS invoices,
         COALESCE(SUM(s.grand_total), 0)::text AS sales
       FROM dates
       LEFT JOIN sales s
         ON (s.created_at AT TIME ZONE '${STORE_TZ}')::date = dates.d
         AND s.status <> 'CANCELLED'
       GROUP BY dates.d
       ORDER BY dates.d ASC`,
      [safeDays],
    );

    return rows.map((row: Record<string, any>) => ({
      isoDate: row.iso_date,
      date: row.label,
      invoices: Number(row.invoices),
      sales: fromPaise(toPaise(String(row.sales))),
    }));
  }

  async getPaymentSummary(range = '7D') {
    const predicate = this.rangePredicate('paid_at', range);
    const rows = await this.dataSource.query(
      `SELECT
         method,
         COUNT(*)::int AS count,
         COALESCE(SUM(amount), 0)::text AS total
       FROM payments
       WHERE payment_type = 'SALE_PAYMENT' AND status <> 'REVERSED' AND ${predicate}
       GROUP BY method
       ORDER BY SUM(amount) DESC`,
    );

    const creditRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(credit_amount), 0)::text AS total
       FROM sales
       WHERE status <> 'CANCELLED' AND credit_amount > 0 AND ${this.rangePredicate('created_at', range)}`,
    );

    const summary = rows.map((r: Record<string, any>) => ({
      method: r.method,
      count: Number(r.count),
      amount: fromPaise(toPaise(String(r.total))),
    }));

    const creditTotal = fromPaise(toPaise(String(creditRows[0]?.total ?? '0')));
    if (creditTotal > 0) {
      summary.push({
        method: 'CREDIT',
        count: Number(creditRows[0]?.count ?? 0),
        amount: creditTotal,
      });
    }

    return summary;
  }

  async getRecentSales(limit = 6) {
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 6));
    const rows = await this.dataSource.query(
      `SELECT s.id, s.invoice_number, s.customer_name, s.cashier_name, s.payment_method,
              s.payment_status, s.status, s.grand_total, s.created_at,
              (SELECT COUNT(*)::int FROM sales_items si WHERE si.sale_id = s.id) AS item_count
       FROM sales s
       ORDER BY s.created_at DESC
       LIMIT $1`,
      [safeLimit],
    );

    return rows.map((row: Record<string, any>) => ({
      id: String(row.id),
      invoiceNumber: row.invoice_number,
      customerName: row.customer_name,
      cashierName: row.cashier_name,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      status: row.status,
      itemCount: Number(row.item_count),
      grandTotal: Number(row.grand_total),
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }
}
