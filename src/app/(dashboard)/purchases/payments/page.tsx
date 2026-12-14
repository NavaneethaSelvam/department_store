"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { IndianRupee, Plus } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PaymentMethod, SupplierPayment } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

export default function SupplierPaymentsPage() {
  const suppliers = usePosStore((s) => s.suppliers);
  const purchases = usePosStore((s) => s.purchases);
  const supplierPayments = usePosStore((s) => s.supplierPayments);
  const settings = usePosStore((s) => s.settings);
  const recordSupplierPayment = usePosStore((s) => s.recordSupplierPayment);

  const cur = settings.currencySymbol;
  const [modalOpen, setModalOpen] = React.useState(false);

  const suppliersWithDue = React.useMemo(
    () => suppliers.filter((s) => s.outstandingBalance > 0),
    [suppliers]
  );

  const [supplierId, setSupplierId] = React.useState(suppliersWithDue[0]?.id || "");
  const [purchaseId, setPurchaseId] = React.useState("");
  const [amount, setAmount] = React.useState(0);
  const [method, setMethod] = React.useState<Exclude<PaymentMethod, "SPLIT" | "CREDIT">>("UPI");
  const [refNo, setRefNo] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);
  const pendingPurchases = purchases.filter(
    (p) => p.supplierId === supplierId && p.paymentStatus !== "PAID"
  );

  const handleOpen = () => {
    const first = suppliersWithDue[0];
    setSupplierId(first?.id || "");
    setAmount(first?.outstandingBalance || 0);
    setPurchaseId("");
    setRefNo("");
    setNotes("");
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (DATA_MODE === "api") {
      try {
        const saved = await apiRegistry.suppliers.createPayment({
          supplierId,
          purchaseId: purchaseId || undefined,
          amount,
          method,
          referenceNumber: refNo || undefined,
          idempotencyKey: `SPAY-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        });
        usePosStore.setState((state) => ({
          supplierPayments: [saved, ...state.supplierPayments],
        }));
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success("Supplier payment recorded");
        setModalOpen(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to record payment");
      }
      return;
    }
    const res = recordSupplierPayment({
      supplierId,
      purchaseId: purchaseId || undefined,
      amount,
      paymentMethod: method,
      referenceNumber: refNo || undefined,
      notes: notes || undefined,
    });
    if (res.ok) {
      toast.success("Supplier payment recorded");
      setModalOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<SupplierPayment>[] = [
    {
      accessorKey: "paidAt",
      header: "Date & Time",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">{formatDateTime(row.original.paidAt)}</span>
      ),
    },
    {
      accessorKey: "supplierName",
      header: "Supplier",
      cell: ({ row }) => <span className="font-medium">{row.original.supplierName}</span>,
    },
    {
      accessorKey: "purchaseNumber",
      header: "Purchase Ref",
      cell: ({ row }) => (
        <span className="font-mono text-sm">{row.original.purchaseNumber || "On Account"}</span>
      ),
    },
    {
      accessorKey: "paymentMethod",
      header: "Method",
      cell: ({ row }) => (
        <Badge variant="secondary">{PAYMENT_METHOD_LABELS[row.original.paymentMethod]}</Badge>
      ),
    },
    {
      accessorKey: "referenceNumber",
      header: "Reference",
      cell: ({ row }) => <span className="text-sm">{row.original.referenceNumber || "-"}</span>,
    },
    {
      accessorKey: "amount",
      header: "Paid Amount",
      cell: ({ row }) => (
        <span className="font-bold tabular-nums text-emerald-700">
          {formatCurrency(row.original.amount, cur)}
        </span>
      ),
    },
    {
      accessorKey: "recordedBy",
      header: "Recorded By",
    },
  ];

  return (
    <PermissionGuard permission="purchases.payment">
      <div className="space-y-5">
        <PageHeader
          title="Supplier Payments & Payables"
          description="Settle pending supplier purchase balances and maintain supplier payment history."
          breadcrumbs={[
            { label: "Purchases", href: "/purchases" },
            { label: "Supplier Payments" },
          ]}
          actions={
            <Button onClick={handleOpen} disabled={suppliersWithDue.length === 0}>
              <Plus className="h-4 w-4" />
              Record Supplier Payment
            </Button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {suppliers.map((sup) => (
            <div
              key={sup.id}
              className="flex items-center justify-between rounded-lg border border-border bg-card p-5"
            >
              <div>
                <p className="text-[15px] font-semibold">{sup.name}</p>
                <p className="text-sm text-muted-foreground">{sup.mobile}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-medium text-muted-foreground">Outstanding</p>
                <p
                  className={`text-lg font-bold tabular-nums ${
                    sup.outstandingBalance > 0 ? "text-rose-600" : "text-emerald-600"
                  }`}
                >
                  {formatCurrency(sup.outstandingBalance, cur)}
                </p>
              </div>
            </div>
          ))}
        </div>

        <DataTable
          columns={columns}
          data={supplierPayments}
          searchPlaceholder="Search payments by supplier or reference..."
        />

        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Record Supplier Payment"
          size="md"
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label requiredMark>Supplier</Label>
              <Select
                value={supplierId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSupplierId(id);
                  const found = suppliers.find((s) => s.id === id);
                  setAmount(found?.outstandingBalance || 0);
                  setPurchaseId("");
                }}
              >
                {suppliersWithDue.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (Due: {formatCurrency(s.outstandingBalance, cur)})
                  </option>
                ))}
              </Select>
            </div>

            {pendingPurchases.length > 0 && (
              <div className="space-y-1.5">
                <Label>Link to Specific Purchase (Optional)</Label>
                <Select value={purchaseId} onChange={(e) => setPurchaseId(e.target.value)}>
                  <option value="">General Account Payment</option>
                  {pendingPurchases.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.purchaseNumber} (Due: {formatCurrency(po.grandTotal - po.paidAmount, cur)})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label requiredMark>Amount ({cur})</Label>
                <Input
                  type="number"
                  step="0.01"
                  max={selectedSupplier?.outstandingBalance || 9999999}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label requiredMark>Payment Method</Label>
                <Select
                  value={method}
                  onChange={(e) =>
                    setMethod(e.target.value as Exclude<PaymentMethod, "SPLIT" | "CREDIT">)
                  }
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="GOOGLE_PAY">Google Pay</option>
                  <option value="PHONEPE">PhonePe</option>
                  <option value="CARD">Card / Bank</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Reference Number</Label>
              <Input
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                placeholder="UTR / Cheque / Receipt ref"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <IndianRupee className="h-4 w-4" />
                Save Payment
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </PermissionGuard>
  );
}
