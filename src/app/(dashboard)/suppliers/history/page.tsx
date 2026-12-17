"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { usePosStore } from "@/store/usePosStore";
import { formatCurrency, formatDate, formatDateTime } from "@/utils/format";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const HISTORY_PAGE_SIZE = 10;

function HistoryPagination({
  page,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}) {
  if (totalItems <= HISTORY_PAGE_SIZE) return null;

  const pageCount = Math.ceil(totalItems / HISTORY_PAGE_SIZE);
  const firstItem = (page - 1) * HISTORY_PAGE_SIZE + 1;
  const lastItem = Math.min(page * HISTORY_PAGE_SIZE, totalItems);

  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3.5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>
        Showing {firstItem}-{lastItem} of {totalItems}
      </span>
      <div className="flex items-center gap-2">
        <span>
          Page {page} of {pageCount}
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => onPageChange(page + 1)}
          disabled={page === pageCount}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function SupplierHistoryContent() {
  const searchParams = useSearchParams();
  const initialId = searchParams.get("supplier") || "";

  const suppliers = usePosStore((s) => s.suppliers);
  const purchases = usePosStore((s) => s.purchases);
  const supplierPayments = usePosStore((s) => s.supplierPayments);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [selectedId, setSelectedId] = React.useState(initialId);
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [scrollToHistory, setScrollToHistory] = React.useState(false);
  const [supplierPage, setSupplierPage] = React.useState(1);
  const [purchasePage, setPurchasePage] = React.useState(1);
  const [paymentPage, setPaymentPage] = React.useState(1);
  const supplier = suppliers.find((s) => s.id === selectedId);

  React.useEffect(() => {
    setSupplierPage(1);
    setPurchasePage(1);
    setPaymentPage(1);
  }, [selectedId, fromDate, toDate]);

  React.useEffect(() => {
    if (!scrollToHistory || !selectedId) return;
    document.getElementById("supplier-history-records")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
    setScrollToHistory(false);
  }, [scrollToHistory, selectedId]);

  const openSupplierHistory = (supplierId: string) => {
    setSelectedId(supplierId);
    setScrollToHistory(true);
  };

  const supPurchases = purchases.filter((purchase) => {
    if (selectedId && purchase.supplierId !== selectedId) return false;
    if (fromDate && purchase.purchaseDate < fromDate) return false;
    if (toDate && purchase.purchaseDate > toDate) return false;
    return true;
  });
  const supPayments = supplierPayments.filter((payment) => {
    if (selectedId && payment.supplierId !== selectedId) return false;
    const paidAt = new Date(payment.paidAt);
    const paymentDate = Number.isNaN(paidAt.getTime())
      ? ""
      : `${paidAt.getFullYear()}-${String(paidAt.getMonth() + 1).padStart(2, "0")}-${String(paidAt.getDate()).padStart(2, "0")}`;
    if ((fromDate || toDate) && !paymentDate) return false;
    if (fromDate && paymentDate < fromDate) return false;
    if (toDate && paymentDate > toDate) return false;
    return true;
  });
  const supplierPageCount = Math.max(1, Math.ceil(suppliers.length / HISTORY_PAGE_SIZE));
  const purchasePageCount = Math.max(1, Math.ceil(supPurchases.length / HISTORY_PAGE_SIZE));
  const paymentPageCount = Math.max(1, Math.ceil(supPayments.length / HISTORY_PAGE_SIZE));
  const currentSupplierPage = Math.min(supplierPage, supplierPageCount);
  const currentPurchasePage = Math.min(purchasePage, purchasePageCount);
  const currentPaymentPage = Math.min(paymentPage, paymentPageCount);
  const visibleSuppliers = suppliers.slice(
    (currentSupplierPage - 1) * HISTORY_PAGE_SIZE,
    currentSupplierPage * HISTORY_PAGE_SIZE
  );
  const visiblePurchases = supPurchases.slice(
    (currentPurchasePage - 1) * HISTORY_PAGE_SIZE,
    currentPurchasePage * HISTORY_PAGE_SIZE
  );
  const visiblePayments = supPayments.slice(
    (currentPaymentPage - 1) * HISTORY_PAGE_SIZE,
    currentPaymentPage * HISTORY_PAGE_SIZE
  );

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Supplier Purchase & Payment History"
        description="Inspect vendor purchase orders, pending payables, and payment ledger."
        breadcrumbs={[
          { label: "Suppliers", href: "/suppliers" },
          { label: "Supplier History" },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>Filter History</CardTitle>
          <CardDescription>Filter purchase orders and payments by supplier and date.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 p-5 pt-0 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">Supplier</span>
            <Select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              <option value="">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">From Date</span>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">To Date</span>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </label>
          <div className="flex items-end sm:col-span-2 lg:col-span-1 lg:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedId("");
                setFromDate("");
                setToDate("");
              }}
            >
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {!selectedId && (
        <Card>
          <CardHeader>
            <CardTitle>All Supplier Details ({suppliers.length})</CardTitle>
            <CardDescription>
              Select a supplier row to view its purchase and payment history.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>GSTIN</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead className="text-right">Purchases</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleSuppliers.map((item) => {
                  const supplierPurchaseTotal = supPurchases
                    .filter((purchase) => purchase.supplierId === item.id)
                    .reduce((total, purchase) => total + purchase.grandTotal, 0);

                  return (
                    <TableRow
                      key={item.id}
                      className="cursor-pointer"
                      tabIndex={0}
                      aria-label={`View purchase and payment history for ${item.name}`}
                      onClick={() => openSupplierHistory(item.id)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openSupplierHistory(item.id);
                        }
                      }}
                    >
                      <TableCell>
                        <p className="font-semibold">{item.name}</p>
                        <Badge variant={item.status === "ACTIVE" ? "success" : "secondary"}>
                          {item.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <p>{item.contactPerson || "No contact person"}</p>
                        <p className="text-xs text-muted-foreground">{item.mobile}</p>
                        {item.email && (
                          <p className="text-xs text-muted-foreground">{item.email}</p>
                        )}
                      </TableCell>
                      <TableCell className="font-mono">{item.gstin || "N/A"}</TableCell>
                      <TableCell className="max-w-[200px] truncate" title={item.address}>
                        {item.address || "N/A"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(supplierPurchaseTotal, cur)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-rose-600">
                        {formatCurrency(item.outstandingBalance, cur)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={(event) => {
                            event.stopPropagation();
                            openSupplierHistory(item.id);
                          }}
                        >
                          View Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {suppliers.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No supplier details found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <HistoryPagination
              page={currentSupplierPage}
              totalItems={suppliers.length}
              onPageChange={setSupplierPage}
            />
          </CardContent>
        </Card>
      )}

      {supplier && (
        <>
          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-5 text-[15px] sm:grid-cols-4">
              <div>
                <p className="text-sm text-muted-foreground">Supplier &amp; Contact</p>
                <p className="text-base font-semibold">{supplier.name}</p>
                <p className="text-sm">
                  {supplier.contactPerson} · {supplier.mobile}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">GSTIN &amp; Address</p>
                <p className="font-mono font-semibold">{supplier.gstin || "N/A"}</p>
                <p className="text-sm text-muted-foreground">{supplier.address}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Purchases</p>
                <p className="text-xl font-bold tabular-nums">
                  {formatCurrency(
                    supPurchases.reduce((s, p) => s + p.grandTotal, 0),
                    cur
                  )}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Current Outstanding</p>
                <p className="text-xl font-bold tabular-nums text-rose-600">
                  {formatCurrency(supplier.outstandingBalance, cur)}
                </p>
              </div>
            </CardContent>
          </Card>

          <div
            id="supplier-history-records"
            className="grid scroll-mt-24 grid-cols-1 gap-5 lg:grid-cols-2"
          >
            <Card>
              <CardHeader>
                <CardTitle>Purchase Orders ({supPurchases.length})</CardTitle>
                <CardDescription>Stock receipts from this supplier</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>PO / Invoice</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Payment</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiblePurchases.map((po) => (
                      <TableRow key={po.id}>
                        <TableCell>
                          <p className="font-mono text-[15px] font-semibold">{po.purchaseNumber}</p>
                          <p className="text-sm text-muted-foreground">
                            {po.supplierInvoiceNumber}
                          </p>
                          <p
                            className="max-w-[220px] truncate text-xs text-muted-foreground"
                            title={po.items.map((item) => item.name).join(", ")}
                          >
                            Product: {po.items.map((item) => item.name).join(", ")}
                          </p>
                        </TableCell>
                        <TableCell className="text-sm">{formatDate(po.purchaseDate)}</TableCell>
                        <TableCell>
                          <Badge variant={po.paymentStatus === "PAID" ? "success" : "warning"}>
                            {po.paymentStatus}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-[15px] font-semibold tabular-nums">
                          {formatCurrency(po.grandTotal, cur)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {supPurchases.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                          No purchase records match these filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <HistoryPagination
                  page={currentPurchasePage}
                  totalItems={supPurchases.length}
                  onPageChange={setPurchasePage}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Payment Ledger ({supPayments.length})</CardTitle>
                <CardDescription>Payments recorded against supplier balance</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Ref</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiblePayments.map((pay) => (
                      <TableRow key={pay.id}>
                        <TableCell className="text-sm">{formatDateTime(pay.paidAt)}</TableCell>
                        <TableCell className="text-sm">
                          {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                        </TableCell>
                        <TableCell className="font-mono text-sm">
                          {pay.referenceNumber || pay.purchaseNumber || "-"}
                        </TableCell>
                        <TableCell className="text-right text-[15px] font-semibold tabular-nums text-emerald-700">
                          {formatCurrency(pay.amount, cur)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {supPayments.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                          No payment records match these filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <HistoryPagination
                  page={currentPaymentPage}
                  totalItems={supPayments.length}
                  onPageChange={setPaymentPage}
                />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

export default function SupplierHistoryPage() {
  return (
    <PermissionGuard permission="suppliers.view">
      <React.Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading supplier history...</div>}>
        <SupplierHistoryContent />
      </React.Suspense>
    </PermissionGuard>
  );
}
