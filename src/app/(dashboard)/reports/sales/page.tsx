"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Download, FileText, Printer } from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { usePosStore } from "@/store/usePosStore";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { formatCurrency, round2 } from "@/utils/format";
import { exportTableToPdf, exportToExcel } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { TabsBar } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface SalesAggRow {
  label: string;
  secondary?: string;
  count: number;
  discounts: number;
  taxable: number;
  gst: number;
  total: number;
}

export default function SalesReportsPage() {
  const invoices = usePosStore((s) => s.invoices);
  const products = usePosStore((s) => s.products);
  const categories = usePosStore((s) => s.categories);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [tab, setTab] = React.useState("daily");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  const activeInvoices = React.useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.status === "CANCELLED") return false;
      const d = inv.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [invoices, fromDate, toDate]);

  const rows: SalesAggRow[] = React.useMemo(() => {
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
      if (tab === "daily" || tab === "datewise") {
        add(format(dt, "yyyy-MM-dd"), format(dt, "dd MMM yyyy"), 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "weekly") {
        const wk = format(startOfWeek(dt, { weekStartsOn: 1 }), "yyyy-MM-dd");
        add(`Week of ${wk}`, undefined, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "monthly") {
        add(format(startOfMonth(dt), "MMM yyyy"), undefined, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "cashier") {
        add(inv.cashierName, inv.cashierId, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "payment") {
        add(PAYMENT_METHOD_LABELS[inv.paymentMethod], undefined, 1, inv.totalDiscount, inv.taxableTotal, inv.gstTotal, inv.grandTotal);
      } else if (tab === "product") {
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

  const columns: ColumnDef<SalesAggRow>[] = [
    {
      accessorKey: "label",
      header: tab === "product" ? "Product" : tab === "category" ? "Category" : "Dimension",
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
      header: tab === "product" || tab === "category" ? "Units Sold" : "Invoices",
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
      header: "Taxable Value",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.taxable, cur)}</span>
      ),
    },
    {
      accessorKey: "gst",
      header: "Total GST",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs">{formatCurrency(row.original.gst, cur)}</span>
      ),
    },
    {
      accessorKey: "total",
      header: "Net Sales",
      cell: ({ row }) => (
        <span className="tabular-nums font-bold">{formatCurrency(row.original.total, cur)}</span>
      ),
    },
  ];

  const handleExcel = () => {
    exportToExcel(
      rows.map((r) => ({
        Group: r.label,
        Count: r.count,
        Discounts: r.discounts,
        "Taxable Value": r.taxable,
        GST: r.gst,
        "Net Sales": r.total,
      })),
      `sales-report-${tab}`,
      "Sales Report"
    );
    toast.success("Exported Sales Report to Excel");
  };

  const handlePdf = () => {
    exportTableToPdf(
      `Sales Report (${tab.toUpperCase()})`,
      `Period: ${fromDate || "Start"} to ${toDate || "Today"}`,
      ["Group", "Count", "Discounts", "Taxable", "GST", "Net Sales"],
      rows.map((r) => [
        r.label,
        r.count,
        formatCurrency(r.discounts, "Rs."),
        formatCurrency(r.taxable, "Rs."),
        formatCurrency(r.gst, "Rs."),
        formatCurrency(r.total, "Rs."),
      ]),
      `sales-report-${tab}`,
      settings
    );
    toast.success("Exported Sales Report PDF");
  };

  return (
    <PermissionGuard permission="reports.sales">
      <div className="space-y-5">
        <PageHeader
          title="Sales Reports & Analytics"
          description="Daily, weekly, monthly, date-wise, product-wise, category-wise, cashier-wise, and payment-wise sales reports."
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
          onChange={setTab}
          className="no-print"
          tabs={[
            { id: "daily", label: "Daily" },
            { id: "weekly", label: "Weekly" },
            { id: "monthly", label: "Monthly" },
            { id: "datewise", label: "Date-Wise" },
            { id: "product", label: "Product-Wise" },
            { id: "category", label: "Category-Wise" },
            { id: "cashier", label: "Cashier-Wise" },
            { id: "payment", label: "Payment-Wise" },
          ]}
        />

        {rows.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Sales Comparison Chart ({tab})</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows.slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => [formatCurrency(v, cur), "Net Sales"]} />
                  <Bar dataKey="total" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        <DataTable columns={columns} data={rows} searchPlaceholder="Search report rows..." />
      </div>
    </PermissionGuard>
  );
}
