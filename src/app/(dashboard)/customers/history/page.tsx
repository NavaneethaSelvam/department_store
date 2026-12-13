"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { Customer, PaymentMethod } from "@/types";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { getCustomerType } from "@/utils/customer";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { EmptyState } from "@/components/shared/EmptyState";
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

  const mockCustomers = usePosStore((s) => s.customers);
  const mockInvoices = usePosStore((s) => s.invoices);
  const mockPayments = usePosStore((s) => s.customerPayments);
  const settings = usePosStore((s) => s.settings);
  const cur = settings.currencySymbol;

  const [apiCustomers, setApiCustomers] = React.useState<Customer[]>([]);
  const [selectedId, setSelectedId] = React.useState(initialId);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");
  const [apiHistory, setApiHistory] = React.useState<{
    customer: Customer;
    items: Array<{
      id: string;
      invoiceNumber: string;
      grandTotal: number;
      paymentMethod: PaymentMethod;
      status: string;
      createdAt: string;
    }>;
    payments: Array<{
      id: string;
      receiptNumber: string;
      paymentType: string;
      method: Exclude<PaymentMethod, "SPLIT" | "CREDIT">;
      amount: number;
      referenceNumber?: string;
      receivedAt: string;
    }>;
  } | null>(null);

  React.useEffect(() => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    void apiRegistry.customers
      .list({ page: 1, limit: 100 })
      .then((res) => {
        setApiCustomers(res.items);
        if (!selectedId && res.items[0]?.id) {
          setSelectedId(res.items[0].id);
        }
      })
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Unable to load customers");
      })
      .finally(() => setLoading(false));
  }, [selectedId]);

  React.useEffect(() => {
    if (DATA_MODE !== "api" || !selectedId) return;
    setLoading(true);
    void apiRegistry.customers
      .history(selectedId)
      .then((res) => setApiHistory(res))
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Unable to load customer history");
      })
      .finally(() => setLoading(false));
  }, [selectedId]);

  const customers = DATA_MODE === "api" ? apiCustomers : mockCustomers;
  const activeId = selectedId || customers[0]?.id || "";
  const customer =
    DATA_MODE === "api"
      ? apiHistory?.customer || customers.find((c) => c.id === activeId)
      : customers.find((c) => c.id === activeId) || customers[0];

  const custInvoices =
    DATA_MODE === "api"
      ? apiHistory?.items ?? []
      : mockInvoices.filter((i) => i.customerId === customer?.id);

  const custPayments =
    DATA_MODE === "api"
      ? apiHistory?.payments ?? []
      : mockPayments
          .filter((p) => p.customerId === customer?.id)
          .map((p) => ({
            id: p.id,
            receiptNumber: p.id,
            paymentType: "CUSTOMER_CREDIT",
            method: p.paymentMethod,
            amount: p.amount,
            referenceNumber: p.referenceNumber,
            receivedAt: p.receivedAt,
          }));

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
            disabled={customers.length === 0}
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.mobile})
              </option>
            ))}
          </Select>
        }
      />

      {loading && !customer ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading customer history...
          </CardContent>
        </Card>
      ) : !customer ? (
        <EmptyState
          title="No Customers Found"
          description="Create a customer first to inspect their purchase and credit payment ledger."
        />
      ) : (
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
                    {custInvoices.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                          No invoices recorded for this customer yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      custInvoices.map((inv) => (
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
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Payments &amp; Collections ({custPayments.length})</CardTitle>
                <CardDescription>Payments received against invoices and credit balance</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Ref</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {custPayments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                          No payments recorded for this customer yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      custPayments.map((pay) => (
                        <TableRow key={pay.id}>
                          <TableCell className="text-sm">{formatDateTime(pay.receivedAt)}</TableCell>
                          <TableCell className="text-sm">
                            {PAYMENT_METHOD_LABELS[pay.method]}
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {pay.referenceNumber || pay.receiptNumber || "-"}
                          </TableCell>
                          <TableCell className="text-right text-[15px] font-semibold tabular-nums text-emerald-700">
                            {formatCurrency(pay.amount, cur)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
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
