"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Ban, Eye, Plus } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PaymentMethod, SaleInvoice } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { ManagerAuthModal } from "@/components/shared/ConfirmDialog";
import { InvoiceViewer } from "@/components/invoices/InvoiceViewer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/dialog";
import Link from "next/link";

export default function SalesHistoryPage() {
  const mockInvoices = usePosStore((s) => s.invoices);
  const currentUser = usePosStore((s) => s.getCurrentUser());
  const settings = usePosStore((s) => s.settings);
  const cancelInvoice = usePosStore((s) => s.cancelInvoice);
  const hasPermission = usePosStore((s) => s.hasPermission);

  const [apiInvoices, setApiInvoices] = React.useState<SaleInvoice[]>([]);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [paymentFilter, setPaymentFilter] = React.useState<"ALL" | PaymentMethod>("ALL");
  const [selectedInvoice, setSelectedInvoice] = React.useState<SaleInvoice | null>(null);
  const [cancelTarget, setCancelTarget] = React.useState<SaleInvoice | null>(null);
  const cur = settings.currencySymbol;

  const loadSales = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const res = await apiRegistry.sales.list({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        paymentMethod: paymentFilter === "ALL" ? undefined : paymentFilter,
        limit: 100,
      });
      setApiInvoices(res.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load sales history");
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, paymentFilter]);

  React.useEffect(() => {
    void loadSales();
  }, [loadSales]);

  // Cashiers see their own assigned billing history unless they have broader manager/owner roles
  const visibleInvoices = React.useMemo(() => {
    if (DATA_MODE === "api") return apiInvoices;
    return mockInvoices.filter((i) => {
      if (currentUser?.roleId === "CASHIER" && i.cashierId !== currentUser.id) return false;
      const d = i.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      if (paymentFilter !== "ALL" && i.paymentMethod !== paymentFilter) return false;
      return true;
    });
  }, [apiInvoices, mockInvoices, currentUser, fromDate, toDate, paymentFilter]);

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
    ? visibleInvoices.find((i) => i.id === selectedInvoice.id) || selectedInvoice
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

        {loading && visibleInvoices.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Loading sales history...
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={visibleInvoices}
            searchPlaceholder="Search by invoice number, customer, or cashier..."
            toolbarExtras={
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-40"
                />
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-40"
                />
                <Select
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value as "ALL" | PaymentMethod)}
                  className="w-44"
                >
                  <option value="ALL">All Payments</option>
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </Select>
              </div>
            }
          />
        )}

        <Modal
          open={Boolean(liveSelected)}
          onClose={() => setSelectedInvoice(null)}
          title={`Invoice ${liveSelected?.invoiceNumber || ""}`}
          size="xl"
        >
          {liveSelected && (
            <InvoiceViewer
              invoice={liveSelected}
              isDuplicate={liveSelected.reprintCount > 0}
              onReprintLogged={() => {
                if (DATA_MODE === "api") void loadSales();
              }}
            />
          )}
        </Modal>

        <ManagerAuthModal
          open={Boolean(cancelTarget)}
          onClose={() => setCancelTarget(null)}
          onAuthorized={async (authorizer, reason) => {
            if (!cancelTarget) return;
            if (DATA_MODE === "api") {
              try {
                await apiRegistry.sales.cancel(cancelTarget.id, reason);
                toast.success(`Invoice ${cancelTarget.invoiceNumber} cancelled`);
                await loadSales();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Unable to cancel invoice");
              }
              return;
            }
            const res = cancelInvoice(cancelTarget.id, reason, authorizer);
            if (res.ok) toast.success(`Invoice ${cancelTarget.invoiceNumber} cancelled & stock restored`);
            else toast.error(res.error);
          }}
          title={`Cancel Invoice ${cancelTarget?.invoiceNumber || ""}`}
          description="Completed invoices are never deleted. Cancelling marks the invoice CANCELLED, records an audit entry, and reverses customer credit where applicable."
        />
      </div>
    </PermissionGuard>
  );
}
