"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Ban, Eye, Plus } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { SaleInvoice } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { ManagerAuthModal } from "@/components/shared/ConfirmDialog";
import { InvoiceViewer } from "@/components/invoices/InvoiceViewer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import Link from "next/link";

export default function SalesHistoryPage() {
  const invoices = usePosStore((s) => s.invoices);
  const currentUser = usePosStore((s) => s.getCurrentUser());
  const settings = usePosStore((s) => s.settings);
  const cancelInvoice = usePosStore((s) => s.cancelInvoice);
  const hasPermission = usePosStore((s) => s.hasPermission);

  const [selectedInvoice, setSelectedInvoice] = React.useState<SaleInvoice | null>(null);
  const [cancelTarget, setCancelTarget] = React.useState<SaleInvoice | null>(null);
  const cur = settings.currencySymbol;

  // Cashiers see their own assigned billing history unless they have broader manager/owner roles
  const visibleInvoices = React.useMemo(() => {
    if (currentUser?.roleId === "CASHIER") {
      return invoices.filter((i) => i.cashierId === currentUser.id);
    }
    return invoices;
  }, [invoices, currentUser]);

  const columns: ColumnDef<SaleInvoice>[] = [
    {
      accessorKey: "invoiceNumber",
      header: "Invoice No",
      cell: ({ row }) => (
        <span className="font-mono font-semibold">{row.original.invoiceNumber}</span>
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
    },
    {
      accessorKey: "cashierName",
      header: "Cashier",
    },
    {
      accessorKey: "paymentMethod",
      header: "Payment",
      cell: ({ row }) => (
        <Badge variant="secondary">{PAYMENT_METHOD_LABELS[row.original.paymentMethod]}</Badge>
      ),
    },
    {
      accessorKey: "grandTotal",
      header: "Grand Total",
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">
          {formatCurrency(row.original.grandTotal, cur)}
        </span>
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
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => setSelectedInvoice(row.original)}>
            <Eye className="h-3.5 w-3.5" />
            View / Print
          </Button>
          {row.original.status === "COMPLETED" && hasPermission("invoices.cancel") && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setCancelTarget(row.original)}
              className="text-destructive"
            >
              <Ban className="h-3.5 w-3.5" />
              Cancel
            </Button>
          )}
        </div>
      ),
    },
  ];

  const liveSelected = selectedInvoice
    ? invoices.find((i) => i.id === selectedInvoice.id) || selectedInvoice
    : null;

  return (
    <PermissionGuard permission="invoices.view">
      <div className="space-y-5">
        <PageHeader
          title="POS Sales History"
          description="Review completed, returned, and cancelled POS sales. Reprint duplicate invoices without duplicating transactions."
          breadcrumbs={[{ label: "POS Billing", href: "/pos" }, { label: "Sales History" }]}
          actions={
            <Link href="/pos">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" />
                New Sale
              </Button>
            </Link>
          }
        />

        <DataTable
          columns={columns}
          data={visibleInvoices}
          searchPlaceholder="Search by invoice number, customer, or cashier..."
        />

        <Modal
          open={Boolean(liveSelected)}
          onClose={() => setSelectedInvoice(null)}
          title={`Invoice ${liveSelected?.invoiceNumber || ""}`}
          size="xl"
        >
          {liveSelected && (
            <InvoiceViewer invoice={liveSelected} isDuplicate={liveSelected.reprintCount > 0} />
          )}
        </Modal>

        <ManagerAuthModal
          open={Boolean(cancelTarget)}
          onClose={() => setCancelTarget(null)}
          onAuthorized={(authorizer, reason) => {
            if (!cancelTarget) return;
            const res = cancelInvoice(cancelTarget.id, reason, authorizer);
            if (res.ok) toast.success(`Invoice ${cancelTarget.invoiceNumber} cancelled & stock restored`);
            else toast.error(res.error);
          }}
          title={`Cancel Invoice ${cancelTarget?.invoiceNumber || ""}`}
          description="Completed invoices are never deleted. Cancelling marks the invoice CANCELLED, restores stock, and records an audit entry."
        />
      </div>
    </PermissionGuard>
  );
}
