"use client";

import * as React from "react";
import { Download, FileText, IndianRupee, Printer } from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePosStore } from "@/store/usePosStore";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { PaymentMethod } from "@/types";
import { formatCurrency, round2 } from "@/utils/format";
import { exportTableToPdf, exportToExcel } from "@/utils/export";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { StatCard } from "@/components/shared/StatCard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function FinancialReportsPage() {
  const invoices = usePosStore((s) => s.invoices);
  const purchases = usePosStore((s) => s.purchases);
  const returns = usePosStore((s) => s.returns);
  const expenses = usePosStore((s) => s.expenses);
  const suppliers = usePosStore((s) => s.suppliers);
  const customers = usePosStore((s) => s.customers);
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [apiFinancial, setApiFinancial] = React.useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");

  const loadApiFinancial = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const data = await apiRegistry.reports.financial({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      });
      setApiFinancial(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load financial report");
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  React.useEffect(() => {
    void loadApiFinancial();
  }, [loadApiFinancial]);

  const mockMetrics = React.useMemo(() => {
    if (DATA_MODE === "api") {
      return {
        grossSales: 0,
        totalReturns: 0,
        netSales: 0,
        totalDiscounts: 0,
        totalPurchases: 0,
        totalExpenses: 0,
        cogs: 0,
        grossProfitEstimate: 0,
        netOperatingProfit: 0,
        outstandingSupplierPayables: 0,
        customerCreditReceivables: 0,
        paymentRows: [] as Array<{ method: string; amount: number }>,
      };
    }

    const validSales = invoices.filter((i) => {
      if (i.status === "CANCELLED") return false;
      const d = i.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });

    const validPurchases = purchases.filter((p) => {
      if (p.status !== "RECEIVED") return false;
      if (fromDate && p.purchaseDate < fromDate) return false;
      if (toDate && p.purchaseDate > toDate) return false;
      return true;
    });

    const validReturns = returns.filter((r) => {
      const d = r.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });

    const validExpenses = expenses.filter((e) => {
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      return true;
    });

    const grossSales = round2(validSales.reduce((s, i) => s + i.grandTotal, 0));
    const totalReturns = round2(validReturns.reduce((s, r) => s + r.totalRefundAmount, 0));
    const netSales = round2(grossSales - totalReturns);
    const totalDiscounts = round2(validSales.reduce((s, i) => s + i.totalDiscount, 0));
    const totalPurchases = round2(validPurchases.reduce((s, p) => s + p.grandTotal, 0));
    const totalExpenses = round2(validExpenses.reduce((s, e) => s + e.amount, 0));

    let cogs = 0;
    for (const inv of validSales) {
      for (const item of inv.items) {
        const netQty = Math.max(0, item.quantity - item.returnedQty);
        const liveProd = products.find((p) => p.id === item.productId);
        const unitCost =
          settings.costValuationMethod === "LATEST_PURCHASE" && liveProd
            ? liveProd.purchasePrice
            : item.purchasePrice;
        cogs += netQty * unitCost;
      }
    }
    cogs = round2(cogs);

    const netTaxableRevenue = round2(
      validSales.reduce((s, i) => s + i.taxableTotal, 0) -
        validReturns.reduce((s, r) => s + r.totalRefundAmount / 1.12, 0)
    );
    const grossProfitEstimate = round2(netTaxableRevenue - cogs);
    const netOperatingProfit = round2(grossProfitEstimate - totalExpenses);

    const outstandingSupplierPayables = round2(
      suppliers.reduce((s, sup) => s + sup.outstandingBalance, 0)
    );
    const customerCreditReceivables = round2(
      customers.reduce((s, c) => s + c.outstandingBalance, 0)
    );

    const paymentSummary: Record<string, number> = {};
    for (const inv of validSales) {
      const lbl = PAYMENT_METHOD_LABELS[inv.paymentMethod];
      paymentSummary[lbl] = round2((paymentSummary[lbl] || 0) + inv.grandTotal);
    }

    return {
      grossSales,
      totalReturns,
      netSales,
      totalDiscounts,
      totalPurchases,
      totalExpenses,
      cogs,
      grossProfitEstimate,
      netOperatingProfit,
      outstandingSupplierPayables,
      customerCreditReceivables,
      paymentRows: Object.entries(paymentSummary).map(([method, amount]) => ({ method, amount })),
    };
  }, [invoices, purchases, returns, expenses, suppliers, customers, products, settings.costValuationMethod, fromDate, toDate]);

  const metrics =
    DATA_MODE === "api" && apiFinancial
      ? {
          grossSales: Number(apiFinancial.grossSales ?? 0),
          totalReturns: Number(apiFinancial.totalReturns ?? 0),
          netSales: Number(apiFinancial.netSales ?? 0),
          totalDiscounts: Number(apiFinancial.totalDiscounts ?? 0),
          totalPurchases: Number(apiFinancial.totalPurchases ?? 0),
          totalExpenses: Number(apiFinancial.totalExpenses ?? 0),
          cogs: Number(apiFinancial.cogs ?? 0),
          grossProfitEstimate: Number(apiFinancial.grossProfitEstimate ?? 0),
          netOperatingProfit: Number(apiFinancial.netOperatingProfit ?? 0),
          outstandingSupplierPayables: Number(apiFinancial.outstandingSupplierPayables ?? 0),
          customerCreditReceivables: Number(apiFinancial.customerCreditOutstanding ?? 0),
          paymentRows: Array.isArray(apiFinancial.paymentRows)
            ? (apiFinancial.paymentRows as Array<Record<string, unknown>>).map((p) => ({
                method:
                  PAYMENT_METHOD_LABELS[String(p.method) as PaymentMethod] ||
                  String(p.method ?? ""),
                amount: Number(p.totalCollected ?? 0),
              }))
            : [],
          purchaseIntegrationPending: Boolean(apiFinancial.purchaseIntegrationPending),
        }
      : { ...mockMetrics, purchaseIntegrationPending: false };

  const overviewRows = [
    { metric: "Gross Sales Revenue", amount: metrics.grossSales },
    { metric: "Less: Sales Returns & Refunds", amount: -metrics.totalReturns },
    { metric: "Net Sales Revenue", amount: metrics.netSales },
    { metric: "Total Discounts Granted", amount: metrics.totalDiscounts },
    {
      metric: "Total Stock Purchases",
      amount: metrics.totalPurchases,
      pendingText: "Pending Member 1 Purchases",
    },
    { metric: `Estimated COGS (${settings.costValuationMethod})`, amount: metrics.cogs },
    { metric: "Gross Profit Estimate (Excl. GST)", amount: metrics.grossProfitEstimate },
    { metric: "Total Approved/Posted Expenses", amount: metrics.totalExpenses },
    { metric: "Estimated Net Operating Profit", amount: metrics.netOperatingProfit },
    {
      metric: "Outstanding Supplier Payables",
      amount: metrics.outstandingSupplierPayables,
      pendingText: "Pending Member 1 Suppliers",
    },
    { metric: "Outstanding Customer Credit", amount: metrics.customerCreditReceivables },
  ];

  return (
    <PermissionGuard permission="reports.financial">
      <div className="space-y-5">
        <PageHeader
          title="Financial & Profit Summary Reports"
          description={`Gross profit estimate accounts for returns, discounts, and configured valuation (${settings.costValuationMethod}).`}
          breadcrumbs={[{ label: "Reports" }, { label: "Financial Reports" }]}
          actions={
            <div className="flex flex-wrap gap-2 no-print">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  exportToExcel(
                    overviewRows.map((r) => ({
                      Metric: r.metric,
                      Amount: r.amount ?? r.pendingText ?? "N/A",
                    })),
                    "financial-summary",
                    "Financial"
                  );
                  toast.success("Exported Financial Report to Excel");
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  exportTableToPdf(
                    "Financial & Profit Summary",
                    `Cost Method: ${settings.costValuationMethod}`,
                    ["Metric", "Amount"],
                    overviewRows.map((r) => [
                      r.metric,
                      r.amount !== null ? formatCurrency(r.amount, "Rs.") : (r.pendingText ?? "Pending"),
                    ]),
                    "financial-summary-report",
                    settings
                  );
                  toast.success("Exported Financial Report PDF");
                }}
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print
              </Button>
            </div>
          }
        />

        {DATA_MODE === "api" && metrics.purchaseIntegrationPending && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
            <strong>Member 1 Dependency Note:</strong> Stock purchases and supplier payables are pending Member 1&apos;s Purchases &amp; Suppliers modules. Sales, COGS snapshots, returns, expenses, and customer credit receivables reflect live PostgreSQL records.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Net Sales (After Returns)"
            value={loading && !apiFinancial && DATA_MODE === "api" ? "..." : formatCurrency(metrics.netSales, cur)}
            subtitle={`Discounts: ${formatCurrency(metrics.totalDiscounts, cur)}`}
            icon={<IndianRupee className="h-5 w-5" />}
            tone="blue"
          />
          <StatCard
            title="Gross Profit Estimate"
            value={formatCurrency(metrics.grossProfitEstimate, cur)}
            subtitle={`COGS: ${formatCurrency(metrics.cogs, cur)}`}
            icon={<IndianRupee className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            title="Total Store Expenses"
            value={formatCurrency(metrics.totalExpenses, cur)}
            subtitle={`Net Operating: ${formatCurrency(metrics.netOperatingProfit, cur)}`}
            icon={<IndianRupee className="h-5 w-5" />}
            tone="rose"
          />
          <StatCard
            title="Customer Credit Due"
            value={formatCurrency(metrics.customerCreditReceivables, cur)}
            subtitle={
              metrics.outstandingSupplierPayables !== null
                ? `Supplier Payables: ${formatCurrency(metrics.outstandingSupplierPayables, cur)}`
                : "Supplier Payables: Pending Member 1"
            }
            icon={<IndianRupee className="h-5 w-5" />}
            tone="amber"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Financial Statement Summary</CardTitle>
              <CardDescription>Derived from live billing, returns, expenses, and customer balances</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Financial Line Item</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overviewRows.map((row) => (
                    <TableRow key={row.metric}>
                      <TableCell className="text-xs font-medium">{row.metric}</TableCell>
                      <TableCell className="text-right font-bold tabular-nums text-xs">
                        {row.amount !== null
                          ? formatCurrency(row.amount, cur)
                          : row.pendingText}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment Collection Summary</CardTitle>
              <CardDescription>Collections split across payment methods</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.paymentRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="method" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => formatCurrency(v, cur)} />
                  <Bar dataKey="amount" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      </div>
    </PermissionGuard>
  );
}
