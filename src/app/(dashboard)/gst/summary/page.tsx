"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { formatCurrency, round2 } from "@/utils/format";
import { exportTableToPdf, exportToExcel } from "@/utils/export";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry, GstSummaryResponse } from "@/services/api/endpoints";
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

export default function GstSummaryPage() {
  const invoices = usePosStore((s) => s.invoices);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [apiSummary, setApiSummary] = React.useState<GstSummaryResponse | null>(null);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");

  const loadApiSummary = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const data = await apiRegistry.gst.summary({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      });
      setApiSummary(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load GST summary");
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  React.useEffect(() => {
    void loadApiSummary();
  }, [loadApiSummary]);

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

  const mockSummary = React.useMemo(() => {
    let taxable = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let grand = 0;

    const rateBuckets: Record<
      number,
      { rate: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }
    > = {};

    for (const inv of activeInvoices) {
      taxable += inv.taxableTotal;
      cgst += inv.cgstTotal;
      sgst += inv.sgstTotal;
      igst += inv.igstTotal;
      grand += inv.grandTotal;

      for (const line of inv.items) {
        if (!rateBuckets[line.gstRate]) {
          rateBuckets[line.gstRate] = {
            rate: line.gstRate,
            taxable: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            total: 0,
          };
        }
        rateBuckets[line.gstRate].taxable = round2(
          rateBuckets[line.gstRate].taxable + line.taxableAmount
        );
        rateBuckets[line.gstRate].cgst = round2(rateBuckets[line.gstRate].cgst + line.cgstAmount);
        rateBuckets[line.gstRate].sgst = round2(rateBuckets[line.gstRate].sgst + line.sgstAmount);
        rateBuckets[line.gstRate].igst = round2(rateBuckets[line.gstRate].igst + line.igstAmount);
        rateBuckets[line.gstRate].total = round2(rateBuckets[line.gstRate].total + line.lineTotal);
      }
    }

    return {
      gstin: settings.gstin,
      storeState: settings.storeState,
      storeStateCode: settings.storeStateCode || settings.gstin.slice(0, 2),
      invoiceCount: activeInvoices.length,
      taxable: round2(taxable),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      totalTax: round2(cgst + sgst + igst),
      grand: round2(grand),
      byRate: Object.values(rateBuckets).sort((a, b) => a.rate - b.rate),
    };
  }, [activeInvoices, settings.gstin, settings.storeState, settings.storeStateCode]);

  const summary: GstSummaryResponse =
    DATA_MODE === "api"
      ? apiSummary ?? {
          gstin: settings.gstin,
          storeState: settings.storeState,
          storeStateCode: settings.storeStateCode || "",
          invoiceCount: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
          grand: 0,
          byRate: [],
        }
      : mockSummary;

  const handleExportCsv = async () => {
    if (DATA_MODE !== "api") return;
    try {
      await apiRegistry.reports.downloadCsv(
        "gst",
        { fromDate: fromDate || undefined, toDate: toDate || undefined },
        "gst-summary.csv"
      );
      toast.success("Downloaded GST Summary CSV");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to download CSV");
    }
  };

  const handleExportExcel = () => {
    exportToExcel(
      summary.byRate.map((r) => ({
        "GST Slab (%)": `${r.rate}%`,
        "Taxable Value": r.taxable,
        CGST: r.cgst,
        SGST: r.sgst,
        IGST: r.igst,
        "Total Invoice Value": r.total,
      })),
      "gst-summary",
      "GST Summary"
    );
    toast.success("Exported GST Summary to Excel");
  };

  const handleExportPdf = () => {
    exportTableToPdf(
      "GST Tax Summary Report",
      `GSTIN: ${summary.gstin} | Invoices: ${summary.invoiceCount}`,
      ["GST Slab", "Taxable Value", "CGST", "SGST", "IGST", "Total Value"],
      summary.byRate.map((r) => [
        `${r.rate}%`,
        formatCurrency(r.taxable, "Rs."),
        formatCurrency(r.cgst, "Rs."),
        formatCurrency(r.sgst, "Rs."),
        formatCurrency(r.igst, "Rs."),
        formatCurrency(r.total, "Rs."),
      ]),
      "gst-summary-report",
      settings
    );
    toast.success("Exported GST Summary PDF");
  };

  return (
    <PermissionGuard permission="invoices.view">
      <div className="space-y-5">
        <PageHeader
          title="GST Output Tax Summary"
          description={`Registered GSTIN: ${summary.gstin || settings.gstin} (${summary.storeState || settings.storeState})`}
          breadcrumbs={[{ label: "GST Invoices", href: "/gst" }, { label: "GST Summary" }]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-44"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-44"
              />
              {DATA_MODE === "api" && (
                <Button variant="outline" size="sm" onClick={() => void handleExportCsv()}>
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  CSV
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleExportExcel}>
                <Download className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button variant="outline" size="sm" onClick={handleExportPdf}>
                <FileText className="h-3.5 w-3.5" />
                PDF
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Taxable Value"
            value={formatCurrency(summary.taxable, cur)}
            subtitle={`${summary.invoiceCount} non-cancelled invoices`}
            icon={<FileText className="h-5 w-5" />}
          />
          <StatCard
            title="Total CGST"
            value={formatCurrency(summary.cgst, cur)}
            icon={<FileText className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            title="Total SGST"
            value={formatCurrency(summary.sgst, cur)}
            icon={<FileText className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            title="Total IGST"
            value={formatCurrency(summary.igst, cur)}
            subtitle={
              summary.netTaxLiability !== undefined
                ? `Net After Returns: ${formatCurrency(summary.netTaxLiability, cur)}`
                : `Total Tax Liability: ${formatCurrency(summary.totalTax, cur)}`
            }
            icon={<FileText className="h-5 w-5" />}
            tone="amber"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Tax-Rate-Wise GST Breakdown</CardTitle>
            <CardDescription>Aggregated across GST slabs (0%, 5%, 12%, 18%, 28%)</CardDescription>
          </CardHeader>
          <CardContent>
            {loading && summary.byRate.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Loading GST slab summary...</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>GST Slab</TableHead>
                    <TableHead className="text-right">Taxable Value</TableHead>
                    <TableHead className="text-right">CGST</TableHead>
                    <TableHead className="text-right">SGST</TableHead>
                    <TableHead className="text-right">IGST</TableHead>
                    <TableHead className="text-right">Total Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.byRate.map((row) => (
                    <TableRow key={row.rate}>
                      <TableCell className="font-semibold">{row.rate}% GST</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(row.taxable, cur)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(row.cgst, cur)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(row.sgst, cur)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(row.igst, cur)}
                      </TableCell>
                      <TableCell className="text-right font-bold tabular-nums">
                        {formatCurrency(row.total, cur)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {summary.byRate.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                        No non-cancelled GST invoices found in selected date range.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </PermissionGuard>
  );
}
