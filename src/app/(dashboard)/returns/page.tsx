"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Printer, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PaymentMethod, ReturnCondition, SalesReturn } from "@/types";
import { PAYMENT_METHOD_LABELS, RETURN_REASONS } from "@/constants";
import { formatCurrency, formatDateTime, round2 } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { ManagerAuthModal } from "@/components/shared/ConfirmDialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function SalesReturnsPage() {
  const invoices = usePosStore((s) => s.invoices);
  const returns = usePosStore((s) => s.returns);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const processSalesReturn = usePosStore((s) => s.processSalesReturn);

  const cur = settings.currencySymbol;

  const [invoiceSearch, setInvoiceSearch] = React.useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = React.useState(
    invoices.find((i) => i.status !== "CANCELLED" && i.status !== "RETURNED")?.id || ""
  );
  const [returnInputs, setReturnInputs] = React.useState<
    Record<string, { qty: number; condition: ReturnCondition }>
  >({});
  const [reason, setReason] = React.useState(RETURN_REASONS[0]);
  const [refundMethod, setRefundMethod] =
    React.useState<Exclude<PaymentMethod, "SPLIT" | "CREDIT">>("CASH");
  const [authModalOpen, setAuthModalOpen] = React.useState(false);
  const [receiptReturn, setReceiptReturn] = React.useState<SalesReturn | null>(null);

  const eligibleInvoices = React.useMemo(
    () =>
      invoices.filter((i) => {
        if (i.status === "CANCELLED" || i.status === "RETURNED") return false;
        const q = invoiceSearch.trim().toLowerCase();
        if (!q) return true;
        return (
          i.invoiceNumber.toLowerCase().includes(q) ||
          i.customerName.toLowerCase().includes(q)
        );
      }),
    [invoices, invoiceSearch]
  );

  const activeInvoice = invoices.find((i) => i.id === selectedInvoiceId);

  React.useEffect(() => {
    if (!activeInvoice) {
      setReturnInputs({});
      return;
    }
    const init: Record<string, { qty: number; condition: ReturnCondition }> = {};
    for (const item of activeInvoice.items) {
      init[item.sellableKey] = { qty: 0, condition: "SELLABLE" };
    }
    setReturnInputs(init);
  }, [activeInvoice]);

  const estimatedRefund = React.useMemo(() => {
    if (!activeInvoice) return 0;
    let total = 0;
    for (const line of activeInvoice.items) {
      const inp = returnInputs[line.sellableKey];
      if (!inp || inp.qty <= 0) continue;
      const perUnit = round2(line.lineTotal / line.quantity);
      total += round2(perUnit * inp.qty);
    }
    return round2(total);
  }, [activeInvoice, returnInputs]);

  const handleRequestReturn = () => {
    if (!activeInvoice) {
      toast.error("Select an original invoice");
      return;
    }
    const anySelected = Object.values(returnInputs).some((v) => v.qty > 0);
    if (!anySelected) {
      toast.error("Enter return quantity > 0 for at least one product");
      return;
    }
    setAuthModalOpen(true);
  };

  const handleAuthorizedReturn = (authorizerName: string) => {
    if (!activeInvoice) return;
    const items = activeInvoice.items
      .map((line) => ({
        sellableKey: line.sellableKey,
        quantity: returnInputs[line.sellableKey]?.qty || 0,
        condition: returnInputs[line.sellableKey]?.condition || "SELLABLE",
      }))
      .filter((i) => i.quantity > 0);

    const res = processSalesReturn({
      invoiceId: activeInvoice.id,
      items,
      refundMethod,
      reason,
      authorizedBy: authorizerName,
      idempotencyKey: `RET-${activeInvoice.id}-${Date.now()}`,
    });

    if (res.ok && res.data) {
      toast.success(
        `Processed return ${res.data.returnNumber}. Inventory updated per item condition.`
      );
      setReceiptReturn(res.data);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<SalesReturn>[] = [
    {
      accessorKey: "returnNumber",
      header: "Return No",
      cell: ({ row }) => (
        <span className="font-mono text-[15px] font-semibold">{row.original.returnNumber}</span>
      ),
    },
    {
      accessorKey: "invoiceNumber",
      header: "Original Invoice",
      cell: ({ row }) => <span className="font-mono text-sm">{row.original.invoiceNumber}</span>,
    },
    {
      accessorKey: "createdAt",
      header: "Date",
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
      id: "conditions",
      header: "Items & Condition",
      cell: ({ row }) => (
        <div className="space-y-1 text-sm">
          {row.original.items.map((item) => (
            <div key={item.sellableKey} className="flex items-center gap-2">
              <span>
                {item.quantity}× {item.name}
              </span>
              <Badge variant={item.condition === "SELLABLE" ? "success" : "danger"}>
                {item.condition}
              </Badge>
            </div>
          ))}
        </div>
      ),
    },
    {
      accessorKey: "totalRefundAmount",
      header: "Refund",
      cell: ({ row }) => (
        <span className="font-bold tabular-nums">
          {formatCurrency(row.original.totalRefundAmount, cur)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Receipt",
      cell: ({ row }) => (
        <Button variant="outline" size="xs" onClick={() => setReceiptReturn(row.original)}>
          <Printer className="h-3.5 w-3.5" />
          Receipt
        </Button>
      ),
    },
  ];

  return (
    <PermissionGuard permission="returns.view">
      <div className="space-y-5">
        <PageHeader
          title="Sales Returns & Refunds"
          description="Search original invoices, validate eligible quantities, and route sellable vs damaged returns cleanly."
          breadcrumbs={[{ label: "Sales Returns & Refunds" }]}
        />

        {hasPermission("returns.process") && (
          <Card className="no-print">
            <CardHeader>
              <CardTitle>Process Product Return</CardTitle>
              <CardDescription>
                Sellable items return to active stock; damaged/unsellable items are isolated in Damaged Stock.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Search Invoice</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      placeholder="Filter by invoice number or customer..."
                      className="pl-8"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Select Original Invoice</Label>
                  <Select
                    value={selectedInvoiceId}
                    onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  >
                    <option value="">Choose invoice...</option>
                    {eligibleInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} — {inv.customerName} (
                        {formatCurrency(inv.grandTotal, cur)})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {activeInvoice && (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>Sold / Returned</TableHead>
                        <TableHead>Eligible</TableHead>
                        <TableHead>Return Qty</TableHead>
                        <TableHead>Condition</TableHead>
                        <TableHead className="text-right">Line Refund</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeInvoice.items.map((line) => {
                        const eligible = line.quantity - line.returnedQty;
                        const inp = returnInputs[line.sellableKey] || {
                          qty: 0,
                          condition: "SELLABLE",
                        };
                        const perUnit = round2(line.lineTotal / line.quantity);
                        const lineRefund = round2(perUnit * inp.qty);

                        return (
                          <TableRow key={line.sellableKey}>
                            <TableCell>
                              <p className="text-[15px] font-medium">{line.name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {line.sku} · GST {line.gstRate}%
                              </p>
                            </TableCell>
                            <TableCell className="text-[15px] tabular-nums">
                              {line.quantity} / {line.returnedQty}
                            </TableCell>
                            <TableCell className="text-[15px] font-semibold tabular-nums">
                              {eligible}
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                max={eligible}
                                disabled={eligible === 0}
                                value={inp.qty}
                                onChange={(e) => {
                                  const next = Math.max(
                                    0,
                                    Math.min(eligible, Number(e.target.value))
                                  );
                                  setReturnInputs((prev) => ({
                                    ...prev,
                                    [line.sellableKey]: { ...inp, qty: next },
                                  }));
                                }}
                                className="h-9 w-24 text-[15px]"
                              />
                            </TableCell>
                            <TableCell>
                              <Select
                                value={inp.condition}
                                disabled={eligible === 0}
                                onChange={(e) =>
                                  setReturnInputs((prev) => ({
                                    ...prev,
                                    [line.sellableKey]: {
                                      ...inp,
                                      condition: e.target.value as ReturnCondition,
                                    },
                                  }))
                                }
                                className="h-9 w-52 text-sm"
                              >
                                <option value="SELLABLE">Sellable (Add to Stock)</option>
                                <option value="DAMAGED">Damaged (Exclude from Stock)</option>
                              </Select>
                            </TableCell>
                            <TableCell className="text-right text-[15px] font-semibold tabular-nums">
                              {formatCurrency(lineRefund, cur)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label requiredMark>Return Reason</Label>
                      <Select value={reason} onChange={(e) => setReason(e.target.value)}>
                        {RETURN_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label requiredMark>Refund Method</Label>
                      <Select
                        value={refundMethod}
                        onChange={(e) =>
                          setRefundMethod(
                            e.target.value as Exclude<PaymentMethod, "SPLIT" | "CREDIT">
                          )
                        }
                      >
                        <option value="CASH">Cash Refund</option>
                        <option value="UPI">UPI Refund</option>
                        <option value="CARD">Card Reversal</option>
                      </Select>
                    </div>
                    <div className="flex items-end justify-between gap-3 rounded-md bg-muted/40 p-3.5">
                      <div>
                        <p className="text-sm text-muted-foreground">Total Refund</p>
                        <p className="text-xl font-bold tabular-nums">
                          {formatCurrency(estimatedRefund, cur)}
                        </p>
                      </div>
                      <Button onClick={handleRequestReturn} disabled={estimatedRefund <= 0}>
                        <RotateCcw className="h-4 w-4" />
                        Process Return
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <div className="no-print">
          <DataTable
            columns={columns}
            data={returns}
            searchPlaceholder="Search return history by return no, invoice, or customer..."
          />
        </div>

        <ManagerAuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthorized={(authorizer) => handleAuthorizedReturn(authorizer)}
          title="Authorize Sales Return & Refund"
          description={`Confirm refund of ${formatCurrency(estimatedRefund, cur)} for invoice ${
            activeInvoice?.invoiceNumber || ""
          }.`}
          requireReason={false}
        />

        <Modal
          open={Boolean(receiptReturn)}
          onClose={() => setReceiptReturn(null)}
          title={`Sales Return Receipt — ${receiptReturn?.returnNumber || ""}`}
          size="md"
          footer={
            <div className="flex gap-2 no-print">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print Receipt
              </Button>
              <Button size="sm" onClick={() => setReceiptReturn(null)}>
                Close
              </Button>
            </div>
          }
        >
          {receiptReturn && (
            <div className="space-y-3 rounded-md border border-slate-300 bg-white p-5 text-sm text-slate-900">
              <div className="border-b border-slate-200 pb-2 text-center">
                <p className="text-base font-bold uppercase">{settings.storeName}</p>
                <p className="font-semibold text-blue-900">SALES RETURN &amp; REFUND RECEIPT</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <p>
                  Return No: <strong>{receiptReturn.returnNumber}</strong>
                </p>
                <p className="text-right">Date: {formatDateTime(receiptReturn.createdAt)}</p>
                <p>
                  Orig Invoice: <strong>{receiptReturn.invoiceNumber}</strong>
                </p>
                <p className="text-right">Customer: {receiptReturn.customerName}</p>
              </div>
              <div className="space-y-1.5 border-y border-slate-200 py-2.5">
                {receiptReturn.items.map((item) => (
                  <div key={item.sellableKey} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.name} ({item.condition})
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(item.refundAmount, cur)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-base font-bold">
                <span>
                  Refunded via {PAYMENT_METHOD_LABELS[receiptReturn.refundMethod]}
                </span>
                <span>{formatCurrency(receiptReturn.totalRefundAmount, cur)}</span>
              </div>
              <p className="text-xs text-slate-600">
                Reason: {receiptReturn.reason} · Authorized by: {receiptReturn.authorizedBy}
              </p>
            </div>
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
