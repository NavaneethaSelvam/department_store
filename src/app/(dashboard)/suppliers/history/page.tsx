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
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function SupplierHistoryContent() {
  const searchParams = useSearchParams();
  const initialId = searchParams.get("supplier") || "";

  const suppliers = usePosStore((s) => s.suppliers);
  const purchases = usePosStore((s) => s.purchases);
  const supplierPayments = usePosStore((s) => s.supplierPayments);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [selectedId, setSelectedId] = React.useState(initialId || suppliers[0]?.id || "");
  const supplier = suppliers.find((s) => s.id === selectedId) || suppliers[0];

  const supPurchases = purchases.filter((p) => p.supplierId === supplier?.id);
  const supPayments = supplierPayments.filter((p) => p.supplierId === supplier?.id);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Supplier Purchase & Payment History"
        description="Inspect vendor purchase orders, pending payables, and payment ledger."
        breadcrumbs={[
          { label: "Suppliers", href: "/suppliers" },
          { label: "Supplier History" },
        ]}
        actions={
          <Select
            value={supplier?.id || ""}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-64"
          >
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        }
      />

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

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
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
                    {supPurchases.map((po) => (
                      <TableRow key={po.id}>
                        <TableCell>
                          <p className="font-mono text-[15px] font-semibold">{po.purchaseNumber}</p>
                          <p className="text-sm text-muted-foreground">
                            {po.supplierInvoiceNumber}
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
                  </TableBody>
                </Table>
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
                    {supPayments.map((pay) => (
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
                  </TableBody>
                </Table>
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
