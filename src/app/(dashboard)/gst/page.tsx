"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { Download, Eye, FileText } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { InvoiceStatus, SaleInvoice } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { downloadInvoicePdf } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { InvoiceViewer } from "@/components/invoices/InvoiceViewer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/dialog";

export default function GstInvoiceListPage() {
  const invoices = usePosStore((s) => s.invoices);
  const settings = usePosStore((s) => s.settings);

  const [statusFilter, setStatusFilter] = React.useState<"ALL" | InvoiceStatus>("ALL");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [previewInvoice, setPreviewInvoice] = React.useState<SaleInvoice | null>(null);
  const cur = settings.currencySymbol;

  const filtered = React.useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
      const d = inv.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [invoices, statusFilter, fromDate, toDate]);

  const columns: ColumnDef<SaleInvoice>[] = [
    {
      accessorKey: "invoiceNumber",
      header: "Invoice No",
      cell: ({ row }) => (
        <Link
          href={`/gst/details?invoice=${encodeURIComponent(row.original.invoiceNumber)}`}
          className="font-mono font-semibold text-primary hover:underline"
        >
          {row.original.invoiceNumber}
        </Link>
      ),
    },
    {
      accessorKey: "createdAt",
      header: "Date & Time",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {formatDateTime(row.original.createdAt)}
        </span>
      ),
    },
    {
      accessorKey: "customerName",
      header: "Customer",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.customerName}</p>
          {row.original.customerGstin && (
            <p className="font-mono text-xs text-muted-foreground">
              GSTIN: {row.original.customerGstin}
            </p>
          )}
        </div>
      ),
    },
    {
      accessorKey: "taxableTotal",
      header: "Taxable",
      cell: ({ row }) => (
        <span className="tabular-nums">
          {formatCurrency(row.original.taxableTotal, cur)}
        </span>
      ),
    },
    {
      id: "gstSplit",
      header: "CGST / SGST / IGST",
      cell: ({ row }) => {
        const inv = row.original;
        return inv.isInterState ? (
          <span className="tabular-nums">IGST: {formatCurrency(inv.igstTotal, cur)}</span>
        ) : (
          <span className="tabular-nums">
            {formatCurrency(inv.cgstTotal, cur)} + {formatCurrency(inv.sgstTotal, cur)}
          </span>
        );
      },
    },
    {
      accessorKey: "grandTotal",
      header: "Final Amount",
      cell: ({ row }) => (
        <span className="font-bold tabular-nums">{formatCurrency(row.original.grandTotal, cur)}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.status === "COMPLETED"
              ? "success"
              : row.original.status === "CANCELLED"
              ? "danger"
              : "warning"
          }
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button variant="outline" size="xs" onClick={() => setPreviewInvoice(row.original)}>
            <Eye className="h-3.5 w-3.5" />
            Print / View
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              downloadInvoicePdf(row.original, settings, row.original.reprintCount > 0);
              toast.success("Downloaded PDF");
            }}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <PermissionGuard permission="invoices.view">
      <div className="space-y-5">
        <PageHeader
          title="GST Tax Invoices"
          description="Sequential GST-compliant tax invoices with CGST, SGST, IGST breakdown, thermal & A4 printing, and PDF export."
          breadcrumbs={[{ label: "GST Invoices" }, { label: "Invoice List" }]}
          actions={
            <Link href="/gst/summary">
              <Button variant="outline" size="sm">
                <FileText className="h-3.5 w-3.5" />
                GST Summary
              </Button>
            </Link>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search invoice number, customer, or GSTIN..."
          toolbarExtras={
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-44"
                title="From Date"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-44"
                title="To Date"
              />
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "ALL" | InvoiceStatus)}
                className="w-48"
              >
                <option value="ALL">All Statuses</option>
                <option value="COMPLETED">Completed</option>
                <option value="PARTIALLY_RETURNED">Partially Returned</option>
                <option value="RETURNED">Returned</option>
                <option value="CANCELLED">Cancelled</option>
              </Select>
            </div>
          }
        />

        <Modal
          open={Boolean(previewInvoice)}
          onClose={() => setPreviewInvoice(null)}
          title={`Tax Invoice — ${previewInvoice?.invoiceNumber || ""}`}
          size="xl"
        >
          {previewInvoice && (
            <InvoiceViewer
              invoice={invoices.find((i) => i.id === previewInvoice.id) || previewInvoice}
            />
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
