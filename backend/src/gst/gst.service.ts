import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { fromPaise, toPaise } from '../common/money.util';
import { SettingsService } from '../settings/settings.service';
import { SalesService } from '../sales/sales.service';

@Injectable()
export class GstService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: SettingsService,
    private readonly salesService: SalesService,
  ) {}

  async listInvoices(
    query: {
      search?: string;
      status?: string;
      fromDate?: string;
      toDate?: string;
      page?: number;
      limit?: number;
    },
    actor: any,
  ) {
    return this.salesService.listSales(query, actor);
  }

  async getSummary(query: { fromDate?: string; toDate?: string }) {
    const store = await this.settings.getSettings();
    const values: unknown[] = [];
    const where: string[] = [`s.status <> 'CANCELLED'`];

    if (query.fromDate) {
      values.push(query.fromDate);
      where.push(`s.created_at::date >= $${values.length}::date`);
    }
    if (query.toDate) {
      values.push(query.toDate);
      where.push(`s.created_at::date <= $${values.length}::date`);
    }

    const clause = `WHERE ${where.join(' AND ')}`;

    const [aggRows, rateRows, retAggRows] = await Promise.all([
      this.dataSource.query(
        `SELECT
           COUNT(*)::int AS invoice_count,
           COALESCE(SUM(s.taxable_total), 0)::text AS taxable_total,
           COALESCE(SUM(s.cgst_total), 0)::text AS cgst_total,
           COALESCE(SUM(s.sgst_total), 0)::text AS sgst_total,
           COALESCE(SUM(s.igst_total), 0)::text AS igst_total,
           COALESCE(SUM(s.gst_total), 0)::text AS gst_total,
           COALESCE(SUM(s.grand_total), 0)::text AS grand_total
         FROM sales s ${clause}`,
        values,
      ),
      this.dataSource.query(
        `SELECT
           si.gst_rate::numeric AS gst_rate,
           COALESCE(SUM(si.taxable_amount), 0)::text AS taxable_total,
           COALESCE(SUM(si.cgst_amount), 0)::text AS cgst_total,
           COALESCE(SUM(si.sgst_amount), 0)::text AS sgst_total,
           COALESCE(SUM(si.igst_amount), 0)::text AS igst_total,
           COALESCE(SUM(si.line_total), 0)::text AS line_total
         FROM sales_items si
         INNER JOIN sales s ON s.id = si.sale_id
         ${clause}
         GROUP BY si.gst_rate
         ORDER BY si.gst_rate ASC`,
        values,
      ),
      this.dataSource.query(
        `SELECT
           COALESCE(SUM(r.taxable_refund_total), 0)::text AS taxable_refund,
           COALESCE(SUM(r.cgst_refund_total), 0)::text AS cgst_refund,
           COALESCE(SUM(r.sgst_refund_total), 0)::text AS sgst_refund,
           COALESCE(SUM(r.igst_refund_total), 0)::text AS igst_refund,
           COALESCE(SUM(r.total_refund_amount), 0)::text AS total_refund
         FROM returns r
         WHERE r.status IN ('APPROVED', 'REFUNDED')
           ${query.fromDate ? `AND r.return_date >= '${query.fromDate.replace(/[^0-9-]/g, '')}'::date` : ''}
           ${query.toDate ? `AND r.return_date <= '${query.toDate.replace(/[^0-9-]/g, '')}'::date` : ''}`,
      ),
    ]);

    const agg = aggRows[0] ?? {};
    const ret = retAggRows[0] ?? {};

    const taxablePaise = toPaise(String(agg.taxable_total ?? '0'));
    const cgstPaise = toPaise(String(agg.cgst_total ?? '0'));
    const sgstPaise = toPaise(String(agg.sgst_total ?? '0'));
    const igstPaise = toPaise(String(agg.igst_total ?? '0'));
    const gstPaise = cgstPaise + sgstPaise + igstPaise;
    const grandPaise = toPaise(String(agg.grand_total ?? '0'));

    const retTaxPaise =
      toPaise(String(ret.cgst_refund ?? '0')) +
      toPaise(String(ret.sgst_refund ?? '0')) +
      toPaise(String(ret.igst_refund ?? '0'));

    return {
      gstin: store.gstin,
      storeState: store.storeState,
      storeStateCode: store.storeStateCode,
      invoiceCount: Number(agg.invoice_count ?? 0),
      taxable: fromPaise(taxablePaise),
      cgst: fromPaise(cgstPaise),
      sgst: fromPaise(sgstPaise),
      igst: fromPaise(igstPaise),
      totalTax: fromPaise(gstPaise),
      grand: fromPaise(grandPaise),
      returnsAdjustment: {
        taxableRefund: fromPaise(toPaise(String(ret.taxable_refund ?? '0'))),
        taxRefund: fromPaise(retTaxPaise),
        totalRefund: fromPaise(toPaise(String(ret.total_refund ?? '0'))),
      },
      netTaxLiability: fromPaise(Math.max(0, gstPaise - retTaxPaise)),
      byRate: rateRows.map((row: Record<string, any>) => ({
        rate: Number(row.gst_rate),
        taxable: fromPaise(toPaise(String(row.taxable_total))),
        cgst: fromPaise(toPaise(String(row.cgst_total))),
        sgst: fromPaise(toPaise(String(row.sgst_total))),
        igst: fromPaise(toPaise(String(row.igst_total))),
        total: fromPaise(toPaise(String(row.line_total))),
      })),
    };
  }
}
