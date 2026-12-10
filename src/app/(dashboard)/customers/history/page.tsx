"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { usePosStore } from "@/store/usePosStore";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { getCustomerType } from "@/utils/customer";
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

function CustomerHistoryContent() {
  const searchParams = useSearchParams();
  const initialId = searchParams.get("customer") || "";

  const customers = usePosStore((s) => s.customers);
  const invoices = usePosStore((s) => s.invoices);
  const customerPayments = usePosStore((s) => s.customerPayments);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [selectedId, setSelectedId] = React.useState(initialId || customers[0]?.id || "");
  const customer = customers.find((c) => c.id === selectedId) || customers[0];

  const custInvoices = invoices.filter((i) => i.customerId === customer?.id);
  const custPayments = customerPayments.filter((p) => p.customerId === customer?.id);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customer Purchase & Credit History"
        description="Inspect registered customer bills, credit usage, and payment collections."
        breadcrumbs={[
          { label: "Customers", href: "/customers" },
          { label: "Customer History" },
        ]}
        actions={
          <Select
            value={customer?.id || ""}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-64"
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.mobile})
              </option>
            ))}
          </Select>
        }
      />

      {customer && (
        <>
          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-5 text-[15px] sm:grid-cols-4">
              <div>
                <p className="text-sm text-muted-foreground">Customer</p>
                <p className="text-base font-semibold">{customer.name}</p>
                <p className="text-sm">{customer.mobile}</p>
                <Badge
                  variant={getCustomerType(customer) === "B2B" ? "default" : "secondary"}
                  className="mt-1"
                >
                  {getCustomerType(customer)}
                </Badge>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">GSTIN &amp; Credit Limit</p>
                <p className="font-mono font-semibold">{customer.gstin || "B2C Retail"}</p>
                <p className="text-sm">
                  {customer.creditEnabled
                    ? `Credit Limit: ${formatCurrency(customer.creditLimit, cur)}`
                    : "Cash / Digital Only"}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Lifetime Purchases</p>
                <p className="text-xl font-bold tabular-nums">
                  {formatCurrency(
                    custInvoices
                      .filter((i) => i.status !== "CANCELLED")
                      .reduce((s, i) => s + i.grandTotal, 0),
                    cur
                  )}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Outstanding Credit</p>
                <p className="text-xl font-bold tabular-nums text-amber-600">
                  {formatCurrency(customer.outstandingBalance, cur)}
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Billing History ({custInvoices.length})</CardTitle>
                <CardDescription>Invoices billed to this customer</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice No</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Payment</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {custInvoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-[15px] font-semibold">
                          <Link
                            href={`/gst/details?invoice=${encodeURIComponent(inv.invoiceNumber)}`}
                            className="text-primary hover:underline"
                          >
                            {inv.invoiceNumber}
                          </Link>
                        </TableCell>
                        <TableCell className="text-sm">{formatDateTime(inv.createdAt)}</TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {PAYMENT_METHOD_LABELS[inv.paymentMethod]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-[15px] font-semibold tabular-nums">
                          {formatCurrency(inv.grandTotal, cur)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Credit Collections ({custPayments.length})</CardTitle>
                <CardDescription>Payments received against credit balance</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Ref</TableHead>
                      <TableHead className="text-right">Collected</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {custPayments.map((pay) => (
                      <TableRow key={pay.id}>
                        <TableCell className="text-sm">{formatDateTime(pay.receivedAt)}</TableCell>
                        <TableCell className="text-sm">
                          {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                        </TableCell>
                        <TableCell className="font-mono text-sm">
                          {pay.referenceNumber || "-"}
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

export default function CustomerHistoryPage() {
  return (
    <PermissionGuard permission="customers.view">
      <React.Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading customer history...</div>}>
        <CustomerHistoryContent />
      </React.Suspense>
    </PermissionGuard>
  );
}
