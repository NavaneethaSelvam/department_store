"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Check, Printer, RotateCcw, Search, Wallet } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { PaymentMethod, ReturnCondition, SaleInvoice, SalesReturn } from "@/types";
import { PAYMENT_METHOD_LABELS, RETURN_REASONS } from "@/constants";
import { formatCurrency, formatDateTime, round2 } from "@/utils/format";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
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

type RefundMethodOption = Exclude<PaymentMethod, "SPLIT" | "CREDIT"> | "CREDIT_ADJUSTMENT";

export default function SalesReturnsPage() {
  const mockInvoices = usePosStore((s) => s.invoices);
  const mockReturns = usePosStore((s) => s.returns);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const processSalesReturn = usePosStore((s) => s.processSalesReturn);

  const cur = settings.currencySymbol;

  const [apiInvoices, setApiInvoices] = React.useState<SaleInvoice[]>([]);
  const [apiReturns, setApiReturns] = React.useState<SalesReturn[]>([]);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");
  const [submitting, setSubmitting] = React.useState(false);

  const [invoiceSearch, setInvoiceSearch] = React.useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = React.useState("");
  const [returnInputs, setReturnInputs] = React.useState<
    Record<string, { qty: number; condition: ReturnCondition }>
  >({});
  const [reason, setReason] = React.useState(RETURN_REASONS[0]);
  const [refundMethod, setRefundMethod] = React.useState<RefundMethodOption>("CASH");
  const [authModalOpen, setAuthModalOpen] = React.useState(false);
  const [receiptReturn, setReceiptReturn] = React.useState<SalesReturn | null>(null);

  const loadData = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const [salesRes, returnsRes] = await Promise.all([
        apiRegistry.sales.list({ limit: 100 }),
        apiRegistry.returns.list({ limit: 100 }),
      ]);
      setApiInvoices(salesRes.items);
      setApiReturns(returnsRes.items);
      if (!selectedInvoiceId) {
        const firstEligible = salesRes.items.find(
          (i) => i.status !== "CANCELLED" && i.status !== "RETURNED"
        );
        if (firstEligible) setSelectedInvoiceId(firstEligible.id);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load sales returns data");
    } finally {
      setLoading(false);
    }
  }, [selectedInvoiceId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const invoices = DATA_MODE === "api" ? apiInvoices : mockInvoices;
  const returns = DATA_MODE === "api" ? apiReturns : mockReturns;

  React.useEffect(() => {
    if (DATA_MODE !== "api" && !selectedInvoiceId) {
      const first = mockInvoices.find((i) => i.status !== "CANCELLED" && i.status !== "RETURNED");
      if (first) setSelectedInvoiceId(first.id);
    }
  }, [mockInvoices, selectedInvoiceId]);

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

  const handleAuthorizedReturn = async (authorizerName: string) => {
    if (!activeInvoice) return;
    const items = activeInvoice.items
      .map((line) => ({
        sellableKey: line.sellableKey,
        quantity: returnInputs[line.sellableKey]?.qty || 0,
        condition: returnInputs[line.sellableKey]?.condition || "SELLABLE",
      }))
      .filter((i) => i.quantity > 0);

    if (DATA_MODE === "api") {
      setSubmitting(true);
      try {
        const keyBase = `RET-${activeInvoice.id}-${Date.now()}`;
        const created = await apiRegistry.returns.create({
          saleId: activeInvoice.id,
          items,
          reason,
          idempotencyKey: `${keyBase}-CREATE`,
        });
        const approved = await apiRegistry.returns.approve(created.id);
        const refunded = await apiRegistry.returns.refund(approved.id, {
          refundMethod,
          idempotencyKey: `${keyBase}-REFUND`,
        });
        toast.success(
          refunded.inventorySyncStatus === "PENDING_INTEGRATION"
            ? `Return ${refunded.returnNumber} refunded. Inventory sync pending Member 1 integration.`
            : `Return ${refunded.returnNumber} approved and refunded.`
        );
        setReceiptReturn(refunded);
        await loadData();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to process return");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const res = processSalesReturn({
      invoiceId: activeInvoice.id,
      items,
      refundMethod: refundMethod === "CREDIT_ADJUSTMENT" ? "CASH" : refundMethod,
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

  const handleApprovePending = async (ret: SalesReturn) => {
    try {
      await apiRegistry.returns.approve(ret.id);
      toast.success(`Approved return ${ret.returnNumber}`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to approve return");
    }
  };

  const handleIssueRefund = async (ret: SalesReturn) => {
    try {
      const refunded = await apiRegistry.returns.refund(ret.id, {
        refundMethod: "CASH",
        idempotencyKey: `REFUND-${ret.id}-${Date.now()}`,
      });
      toast.success(`Refunded ${refunded.returnNumber}`);
      setReceiptReturn(refunded);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to issue refund");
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
        <div className="space-y-1">
          <span className="font-bold tabular-nums">
            {formatCurrency(row.original.refund?.amount ?? row.original.totalRefundAmount, cur)}
          </span>
          <div className="text-xs text-muted-foreground">
            {refundMethodLabel(row.original.refund?.refundMethod ?? row.original.refundMethod)}
          </div>
          {row.original.status && (
            <div>
              <Badge
                variant={
                  row.original.status === "REFUNDED"
                    ? "success"
                    : row.original.status === "APPROVED"
                    ? "secondary"
                    : row.original.status === "REJECTED"
                    ? "danger"
                    : "warning"
                }
              >
                {row.original.status}
              </Badge>
            </div>
          )}
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1">
          {DATA_MODE === "api" && row.original.status === "PENDING_APPROVAL" && hasPermission("returns.process") && (
            <Button variant="outline" size="xs" onClick={() => void handleApprovePending(row.original)}>
              <Check className="h-3.5 w-3.5" />
              Approve
            </Button>
          )}
          {DATA_MODE === "api" && row.original.status === "APPROVED" && hasPermission("returns.process") && (
            <Button variant="success" size="xs" onClick={() => void handleIssueRefund(row.original)}>
              <Wallet className="h-3.5 w-3.5" />
              Refund
            </Button>
          )}
          <Button variant="outline" size="xs" onClick={() => setReceiptReturn(row.original)}>
            <Printer className="h-3.5 w-3.5" />
            Receipt
          </Button>
        </div>
      ),
    },
  ];

  const refundMethodLabel = (method?: string) => {
    if (!method) return "Pending";
    if (method === "CREDIT_ADJUSTMENT") return "Credit Adjustment";
    return PAYMENT_METHOD_LABELS[method as PaymentMethod] || method;
  };

  const handlePrintReturnInvoice = () => {
    document.body.classList.add("invoice-print-active");
    try {
      window.print();
    } finally {
      document.body.classList.remove("invoice-print-active");
    }
  };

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
                Sellable items route to active stock; damaged/unsellable items are recorded as Damaged. Server verifies remaining returnable quantities and pro-rata GST.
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
                        onChange={(e) => setRefundMethod(e.target.value as RefundMethodOption)}
                      >
                        <option value="CASH">Cash Refund</option>
                        <option value="UPI">UPI Refund</option>
                        <option value="CARD">Card Reversal</option>
                        {DATA_MODE === "api" && (
                          <option value="CREDIT_ADJUSTMENT">Customer Credit Adjustment</option>
                        )}
                      </Select>
                    </div>
                    <div className="flex items-end justify-between gap-3 rounded-md bg-muted/40 p-3.5">
                      <div>
                        <p className="text-sm text-muted-foreground">Est. Refund</p>
                        <p className="text-xl font-bold tabular-nums">
                          {formatCurrency(estimatedRefund, cur)}
                        </p>
                      </div>
                      <Button
                        onClick={handleRequestReturn}
                        disabled={estimatedRefund <= 0 || submitting}
                        isLoading={submitting}
                      >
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
            isLoading={loading && returns.length === 0}
            searchPlaceholder="Search return history by return no, invoice, or customer..."
          />
        </div>

        <ManagerAuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthorized={(authorizer) => void handleAuthorizedReturn(authorizer)}
          title="Authorize Sales Return & Refund"
          description={`Confirm refund of ${formatCurrency(estimatedRefund, cur)} for invoice ${
            activeInvoice?.invoiceNumber || ""
          }.`}
          requireReason={false}
        />

        <Modal
          open={Boolean(receiptReturn)}
          onClose={() => setReceiptReturn(null)}
          title={`Return Invoice — ${receiptReturn?.returnNumber || ""}`}
          size="md"
          footer={
            <div className="flex gap-2 no-print">
              <Button variant="outline" size="sm" onClick={handlePrintReturnInvoice}>
                <Printer className="h-3.5 w-3.5" />
                Print Return Invoice
              </Button>
              <Button size="sm" onClick={() => setReceiptReturn(null)}>
                Close
              </Button>
            </div>
          }
        >
          {receiptReturn && (
            <div
              className="invoice-print-root mx-auto w-full max-w-3xl space-y-3 rounded-md border border-slate-300 bg-white p-5 text-sm text-slate-900 print:border-none print:shadow-none"
              data-print-layout="A4"
            >
              <div className="border-b border-slate-200 pb-2 text-center">
                <p className="text-base font-bold uppercase">{settings.storeName}</p>
                <p className="font-semibold text-blue-900">RETURN INVOICE &amp; REFUND RECEIPT</p>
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
              <div className="space-y-1.5 rounded-md bg-slate-50 p-3">
                <div className="flex justify-between">
                  <span>{receiptReturn.refund ? "Amount Refunded" : "Expected Refund Amount"}</span>
                  <strong className="tabular-nums">
                    {formatCurrency(
                      receiptReturn.refund?.amount ?? receiptReturn.totalRefundAmount,
                      cur
                    )}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Refund Payment Mode</span>
                  <strong>
                    {refundMethodLabel(
                      receiptReturn.refund?.refundMethod ?? receiptReturn.refundMethod
                    )}
                  </strong>
                </div>
                {receiptReturn.refund?.referenceNumber && (
                  <div className="flex justify-between gap-3">
                    <span>Payment Reference</span>
                    <strong className="break-all text-right">
                      {receiptReturn.refund.referenceNumber}
                    </strong>
                  </div>
                )}
                {receiptReturn.refund?.refundedAt && (
                  <div className="flex justify-between">
                    <span>Refunded At</span>
                    <strong>{formatDateTime(receiptReturn.refund.refundedAt)}</strong>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-600">
                Reason: {receiptReturn.reason} · Authorized by:{" "}
                {receiptReturn.approvedBy || receiptReturn.authorizedBy || receiptReturn.processedBy}
              </p>
              {receiptReturn.inventorySyncStatus === "PENDING_INTEGRATION" && (
                <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
                  {receiptReturn.inventorySyncNote || "Inventory restock pending Member 1 integration."}
                </p>
              )}
            </div>
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
