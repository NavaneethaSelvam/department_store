"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { usePosStore } from "@/store/usePosStore";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { formatCurrency, formatDateTime, round2 } from "@/utils/format";
import { exportTableToPdf, exportToExcel } from "@/utils/export";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { TabsBar } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface SalesAggRow {
  label: string;
  secondary?: string;
  count: number;
  discounts: number;
  taxable: number;
  gst: number;
  total: number;
  extra?: string;
}

type ReportTabId =
  | "daily-sales"
  | "date-range-sales"
  | "invoices"
  | "customer-sales"
  | "payment-methods"
  | "product-sales"
  | "top-products"
  | "returns"
  | "refunds"
  | "cash-collection"
  | "upi-collection"
  | "sales-summary"
  | "net-sales"
  | "weekly"
  | "monthly"
  | "category";

export default function SalesReportsPage() {
  const invoices = usePosStore((s) => s.invoices);
  const products = usePosStore((s) => s.products);
  const categories = usePosStore((s) => s.categories);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [tab, setTab] = React.useState<ReportTabId>("daily-sales");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("ALL");

  const [apiRows, setApiRows] = React.useState<Record<string, unknown>[]>([]);
  const [apiSummary, setApiSummary] = React.useState<Record<string, unknown> | null>(null);
  const [apiNote, setApiNote] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");

  const loadApiReport = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    setApiNote(null);
    try {
      const params = {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        paymentMethod: paymentMethod === "ALL" ? undefined : paymentMethod,
        limit: 200,
      };
      if (tab === "sales-summary" || tab === "net-sales") {
        const res = await apiRegistry.reports.fetch<Record<string, unknown>>(tab, params);
        const raw = res as unknown as Record<string, unknown>;
        setApiSummary(raw);
        setApiRows([
          { label: "Gross Sales", total: Number(raw.grossSales ?? 0), count: Number(raw.invoiceCount ?? 0) },
          { label: "Total Discounts", total: Number(raw.totalDiscounts ?? 0), count: Number(raw.invoiceCount ?? 0) },
          { label: "Taxable Value", total: Number(raw.taxableTotal ?? 0), count: Number(raw.invoiceCount ?? 0) },
          { label: "Total GST", total: Number(raw.gstTotal ?? 0), count: Number(raw.invoiceCount ?? 0) },
          { label: "Sales Returns", total: -Number(raw.totalReturns ?? 0), count: Number(raw.returnCount ?? 0) },
          { label: "Net Sales", total: Number(raw.netSales ?? 0), count: Number(raw.invoiceCount ?? 0) },
          { label: "Approved/Posted Expenses", total: Number(raw.totalExpenses ?? 0), count: Number(raw.expenseCount ?? 0) },
        ]);
        return;
      }

      const res = await apiRegistry.reports.fetch<Record<string, unknown>>(tab, params);
      setApiRows(res.items || []);
      setApiSummary(res.summary || null);
      if (res.integrationNote) setApiNote(res.integrationNote);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load report");
      setApiRows([]);
      setApiSummary(null);
    } finally {
      setLoading(false);
    }
  }, [fromDate, paymentMethod, tab, toDate]);

  React.useEffect(() => {
    void loadApiReport();
  }, [loadApiReport]);

  // Map API rows into unified SalesAggRow for consistent table + charts + Excel/PDF exports
  const mappedApiRows: SalesAggRow[] = React.useMemo(() => {
    if (DATA_MODE !== "api") return [];
    return apiRows.map((r) => {
      if (tab === "daily-sales" || tab === "date-range-sales") {
        return {
          label: String(r.date ?? ""),
          count: Number(r.invoices ?? 0),
          discounts: Number(r.discounts ?? 0),
          taxable: Number(r.taxable ?? 0),
          gst: Number(r.gst ?? 0),
          total: Number(r.total ?? 0),
        };
      }
      if (tab === "invoices") {
        return {
          label: String(r.invoiceNumber ?? ""),
          secondary: `${String(r.customerName ?? "")} · ${String(r.status ?? "")} · ${String(r.paymentMethod ?? "")}`,
          count: 1,
          discounts: Number(r.discounts ?? 0),
          taxable: Number(r.taxable ?? 0),
          gst: Number(r.gst ?? 0),
          total: Number(r.total ?? 0),
        };
      }
      if (tab === "customer-sales") {
        return {
          label: String(r.customerName ?? ""),
          secondary: `${String(r.customerMobile ?? "")}${Number(r.creditDue ?? 0) > 0 ? ` · Due: ${formatCurrency(Number(r.creditDue), cur)}` : ""}`,
          count: Number(r.invoices ?? 0),
          discounts: Number(r.discounts ?? 0),
          taxable: Number(r.taxable ?? 0),
          gst: Number(r.gst ?? 0),
          total: Number(r.total ?? 0),
        };
      }
      if (tab === "payment-methods") {
        return {
          label: PAYMENT_METHOD_LABELS[String(r.method) as keyof typeof PAYMENT_METHOD_LABELS] || String(r.method ?? ""),
          secondary: `Sales: ${formatCurrency(Number(r.saleCollections ?? 0), cur)} · Credit Due Collected: ${formatCurrency(Number(r.creditCollections ?? 0), cur)}`,
          count: Number(r.transactions ?? 0),
          discounts: 0,
          taxable: Number(r.saleCollections ?? 0),
          gst: Number(r.creditCollections ?? 0),
          total: Number(r.totalCollected ?? 0),
        };
      }
      if (tab === "product-sales" || tab === "top-products") {
        return {
          label: String(r.productName ?? ""),
          secondary: `SKU: ${String(r.sku ?? "")} · HSN: ${String(r.hsnCode ?? "")}`,
          count: Number(r.netQty ?? r.soldQty ?? 0),
          discounts: Number(r.discounts ?? 0),
          taxable: Number(r.taxable ?? 0),
          gst: Number(r.gst ?? 0),
          total: Number(r.total ?? 0),
        };
      }
      if (tab === "returns") {
        return {
          label: String(r.returnNumber ?? ""),
          secondary: `${String(r.invoiceNumber ?? "")} · ${String(r.customerName ?? "")} · ${String(r.status ?? "")}`,
          count: Number(r.quantity ?? 0),
          discounts: 0,
          taxable: Number(r.taxableRefundTotal ?? 0),
          gst: Number(r.gstRefundTotal ?? 0),
          total: Number(r.totalRefundAmount ?? 0),
        };
      }
      if (tab === "refunds") {
        return {
          label: String(r.returnNumber ?? ""),
          secondary: `${String(r.invoiceNumber ?? "")} · ${String(r.refundMethod ?? "")} · ${r.refundedAt ? formatDateTime(String(r.refundedAt)) : ""}`,
          count: 1,
          discounts: 0,
          taxable: 0,
          gst: 0,
          total: Number(r.amount ?? 0),
        };
      }
      if (tab === "cash-collection" || tab === "upi-collection") {
        return {
          label: String(r.receiptNumber ?? ""),
          secondary: `${String(r.customerName ?? "")} · ${String(r.invoiceNumber || r.paymentType || "")}${r.referenceNumber ? ` · Ref: ${String(r.referenceNumber)}` : ""}`,
          count: 1,
          discounts: 0,
          taxable: 0,
          gst: 0,
          total: Number(r.amount ?? 0),
        };
      }
      return {
        label: String(r.label ?? ""),
        count: Number(r.count ?? 0),
        discounts: 0,
        taxable: 0,
        gst: 0,
        total: Number(r.total ?? 0),
      };
    });
  }, [apiRows, cur, tab]);

  // Mock-mode computation fallback
  const activeInvoices = React.useMemo(() => {
    if (DATA_MODE === "api") return [];
    return invoices.filter((inv) => {
      if (inv.status === "CANCELLED") return false;
      const d = inv.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [invoices, fromDate, toDate]);

  const mockRows: SalesAggRow[] = React.useMemo(() => {
    if (DATA_MODE === "api") return [];
    const map: Record<string, SalesAggRow> = {};

    const add = (key: string, secondary: string | undefined, countInc: number, disc: number, tax: number, gst: number, tot: number) => {
      if (!map[key]) {
        map[key] = { label: key, secondary, count: 0, discounts: 0, taxable: 0, gst: 0, total: 0 };
      }
      map[key].count += countInc;
      map[key].discounts = round2(map[key].discounts + disc);
      map[key].taxable = round2(map[key].taxable + tax);
      map[key].gst = round2(map[key].gst + gst);
      map[key].total = round2(map[key].total + tot);
    };

    for (const inv of activeInvoices) {
      const dt = parseISO(inv.createdAt);
      if (tab === "daily-sales" || tab === "date-range-sales" || tab === "invoices") {
        add(
          tab === "invoices" ? inv.invoiceNumber : format(dt, "yyyy-MM-dd"),
          tab === "invoices" ? inv.customerName : format(dt, "dd MMM yyyy"),
          1,
          inv.totalDiscount,
          inv.taxableTotal,
          inv.gstTotal,
          inv.grandTotal
        );
      } else if (tab === "weekly") {
        const wk = format(startOfWeek(dt, { weekStartsOn: 1 }), "yyyy-MM-dd");
        add(`Week of ${wk}`, undefined, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "monthly") {
        add(format(startOfMonth(dt), "MMM yyyy"), undefined, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "customer-sales") {
        add(inv.customerName, inv.customerMobile, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "payment-methods") {
        add(PAYMENT_METHOD_LABELS[inv.paymentMethod], undefined, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "product-sales" || tab === "top-products") {
        for (const item of inv.items) {
          add(
            item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name,
            item.sku,
            item.quantity,
            item.itemDiscountAmount,
            item.taxableAmount,
            round2(item.cgstAmount + item.sgstAmount + item.igstAmount),
            item.lineTotal
          );
        }
      } else if (tab === "category") {
        for (const item of inv.items) {
          const prod = products.find((p) => p.id === item.productId);
          const catName = categories.find((c) => c.id === prod?.categoryId)?.name || "Uncategorized";
          add(
            catName,
            undefined,
            item.quantity,
            item.itemDiscountAmount,
            item.taxableAmount,
            round2(item.cgstAmount + item.sgstAmount + item.igstAmount),
            item.lineTotal
          );
        }
      }
    }

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [activeInvoices, tab, products, categories]);

  const rows = DATA_MODE === "api" ? mappedApiRows : mockRows;

  const isPaymentReport = tab === "payment-methods";
  const columns: ColumnDef<SalesAggRow>[] = [
    {
      accessorKey: "label",
      header:
        tab === "product-sales" || tab === "top-products"
          ? "Product"
          : tab === "customer-sales"
          ? "Customer"
          : tab === "invoices"
          ? "Invoice"
          : tab === "returns" || tab === "refunds"
          ? "Return"
          : tab === "cash-collection" || tab === "upi-collection"
          ? "Receipt"
          : "Dimension",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.label}</p>
          {row.original.secondary && (
            <p className="text-[11px] text-muted-foreground">{row.original.secondary}</p>
          )}
        </div>
      ),
    },
    {
      accessorKey: "count",
      header:
        tab === "product-sales" || tab === "top-products" || tab === "returns"
          ? "Qty"
          : isPaymentReport
          ? "Txns"
          : "Count",
      cell: ({ row }) => <span className="tabular-nums font-semibold">{row.original.count}</span>,
    },
    {
      accessorKey: "discounts",
      header: "Discounts",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.discounts, cur)}</span>
      ),
    },
    {
      accessorKey: "taxable",
      header: isPaymentReport ? "Sale Collections" : "Taxable Value",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.taxable, cur)}</span>
      ),
    },
    {
      accessorKey: "gst",
      header: isPaymentReport ? "Credit Collections" : "Total GST",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.gst, cur)}</span>
      ),
    },
    {
      accessorKey: "total",
      header: isPaymentReport ? "Total Collected" : "Net Amount",
      cell: ({ row }) => (
        <span className="tabular-nums font-bold">{formatCurrency(row.original.total, cur)}</span>
      ),
    },
  ];

  const handleExcel = () => {
    exportToExcel(
      rows.map((r) => ({
        Dimension: r.label,
        Details: r.secondary || "",
        Count: r.count,
        Discounts: r.discounts,
        Taxable: r.taxable,
        GST: r.gst,
        Total: r.total,
      })),
      `report-${tab}`,
      "Report"
    );
    toast.success("Exported Report to Excel");
  };

  const handleCsv = async () => {
    if (DATA_MODE !== "api" || tab === "sales-summary" || tab === "net-sales") return;
    try {
      await apiRegistry.reports.downloadCsv(
        tab,
        {
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          paymentMethod: paymentMethod === "ALL" ? undefined : paymentMethod,
          limit: 500,
        },
        `${tab}-report.csv`
      );
      toast.success(`Downloaded ${tab}.csv`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to download CSV");
    }
  };

  const handlePdf = () => {
    exportTableToPdf(
      `Store Report (${tab.toUpperCase()})`,
      `Period: ${fromDate || "Start"} to ${toDate || "Today"}`,
      ["Dimension", "Count", "Discounts", "Taxable", "GST", "Total"],
      rows.map((r) => [
        r.label,
        r.count,
        formatCurrency(r.discounts, "Rs."),
        formatCurrency(r.taxable, "Rs."),
        formatCurrency(r.gst, "Rs."),
        formatCurrency(r.total, "Rs."),
      ]),
      `report-${tab}`,
      settings
    );
    toast.success("Exported Report PDF");
  };

  const tabsList =
    DATA_MODE === "api"
      ? [
          { id: "daily-sales", label: "Daily Sales" },
          { id: "date-range-sales", label: "Date Range" },
          { id: "invoices", label: "Invoices" },
          { id: "customer-sales", label: "Customer Sales" },
          { id: "payment-methods", label: "Payment Methods" },
          { id: "product-sales", label: "Product Sales" },
          { id: "top-products", label: "Top Products" },
          { id: "returns", label: "Returns" },
          { id: "refunds", label: "Refunds" },
          { id: "cash-collection", label: "Cash Collection" },
          { id: "upi-collection", label: "UPI Collection" },
          { id: "sales-summary", label: "Sales Summary" },
          { id: "net-sales", label: "Net Sales" },
        ]
      : [
          { id: "daily-sales", label: "Daily" },
          { id: "weekly", label: "Weekly" },
          { id: "monthly", label: "Monthly" },
          { id: "date-range-sales", label: "Date-Wise" },
          { id: "product-sales", label: "Product-Wise" },
          { id: "category", label: "Category-Wise" },
          { id: "customer-sales", label: "Customer-Wise" },
          { id: "payment-methods", label: "Payment-Wise" },
        ];

  return (
    <PermissionGuard permission="reports.sales">
      <div className="space-y-5">
        <PageHeader
          title="Sales, Collection & Operational Reports"
          description="Daily, date-range, invoice, customer, payment, product, top-products, returns, refunds, cash/UPI collection, and net sales reports."
          breadcrumbs={[{ label: "Reports" }, { label: "Sales Reports" }]}
          actions={
            <div className="flex flex-wrap items-center gap-2 no-print">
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
              {DATA_MODE === "api" && (
                <Select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="h-9 w-36 text-xs"
                >
                  <option value="ALL">All Payments</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="GOOGLE_PAY">Google Pay</option>
                  <option value="PHONEPE">PhonePe</option>
                  <option value="CARD">Card</option>
                  <option value="SPLIT">Split</option>
                  <option value="CREDIT">Credit</option>
                </Select>
              )}
              {DATA_MODE === "api" && tab !== "sales-summary" && tab !== "net-sales" && (
                <Button variant="outline" size="sm" onClick={() => void handleCsv()}>
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  CSV
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleExcel}>
                <Download className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={handlePdf}>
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

        <TabsBar
          activeTab={tab}
          onChange={(id) => setTab(id as ReportTabId)}
          className="no-print"
          tabs={tabsList}
        />

        {apiNote && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
            {apiNote}
          </div>
        )}

        {apiSummary && Object.keys(apiSummary).length > 0 && (
          <div className="flex flex-wrap gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs">
            {Object.entries(apiSummary)
              .filter(([, val]) => typeof val === "number" || typeof val === "string")
              .slice(0, 6)
              .map(([k, val]) => (
                <div key={k} className="rounded bg-card px-2.5 py-1.5 border border-border">
                  <span className="text-muted-foreground capitalize">{k.replace(/([A-Z])/g, " $1")}: </span>
                  <strong className="tabular-nums">
                    {typeof val === "number" && !k.toLowerCase().includes("count") && !k.toLowerCase().includes("invoices") && !k.toLowerCase().includes("transactions") && !k.toLowerCase().includes("qty")
                      ? formatCurrency(val, cur)
                      : String(val)}
                  </strong>
                </div>
              ))}
          </div>
        )}

        {rows.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Report Comparison Chart ({tab})</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows.slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => [formatCurrency(v, cur), "Amount"]} />
                  <Bar dataKey="total" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        <DataTable
          columns={columns}
          data={rows}
          isLoading={loading && rows.length === 0}
          searchPlaceholder="Search report rows..."
        />
      </div>
    </PermissionGuard>
  );
}
