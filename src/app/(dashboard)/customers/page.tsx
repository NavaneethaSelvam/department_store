"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { Edit, Eye, IndianRupee, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { Customer, CustomerType, PaymentMethod } from "@/types";
import { formatCurrency } from "@/utils/format";
import { getCustomerType } from "@/utils/customer";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";

export default function CustomersPage() {
  const customers = usePosStore((s) => s.customers);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const toggleCustomerStatus = usePosStore((s) => s.toggleCustomerStatus);
  const recordCustomerPayment = usePosStore((s) => s.recordCustomerPayment);

  const [isLoading, setIsLoading] = React.useState(DATA_MODE === "api");
  const [isCollecting, setIsCollecting] = React.useState(false);

  const loadCustomers = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setIsLoading(true);
    try {
      const result = await apiRegistry.customers.list({ page: 1, limit: 100 });
      usePosStore.setState({ customers: result.items });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load customers");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const [editing, setEditing] = React.useState<Customer | null>(null);
  const [payTarget, setPayTarget] = React.useState<Customer | null>(null);
  const [payAmount, setPayAmount] = React.useState(0);
  const [payMethod, setPayMethod] =
    React.useState<Exclude<PaymentMethod, "SPLIT" | "CREDIT">>("CASH");
  const [payRef, setPayRef] = React.useState("");
  const [customerTypeFilter, setCustomerTypeFilter] = React.useState<
    "ALL" | CustomerType
  >("ALL");

  const cur = settings.currencySymbol;
  const customerCounts = React.useMemo(
    () => ({
      ALL: customers.length,
      B2B: customers.filter((customer) => getCustomerType(customer) === "B2B").length,
      B2C: customers.filter((customer) => getCustomerType(customer) === "B2C").length,
    }),
    [customers]
  );
  const filteredCustomers = React.useMemo(
    () =>
      customerTypeFilter === "ALL"
        ? customers
        : customers.filter(
            (customer) => getCustomerType(customer) === customerTypeFilter
          ),
    [customerTypeFilter, customers]
  );

  const handleCollectCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || isCollecting) return;
    if (DATA_MODE === "api") {
      setIsCollecting(true);
      try {
        await apiRegistry.payments.create({
          paymentType: "CUSTOMER_CREDIT",
          customerId: payTarget.id,
          method: payMethod,
          amount: payAmount,
          referenceNumber: payRef.trim() || undefined,
          idempotencyKey: `CUSTPAY-${payTarget.id}-${Date.now()}`,
        });
        toast.success("Credit payment collected");
        setPayTarget(null);
        await loadCustomers();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to collect credit payment");
      } finally {
        setIsCollecting(false);
      }
      return;
    }
    const res = recordCustomerPayment({
      customerId: payTarget.id,
      amount: payAmount,
      paymentMethod: payMethod,
      referenceNumber: payRef || undefined,
    });
    if (res.ok) {
      toast.success("Credit payment collected");
      setPayTarget(null);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<Customer>[] = [
    {
      accessorKey: "name",
      header: "Customer",
      cell: ({ row }) => (
        <div>
          <p className="text-[15px] font-semibold text-foreground">{row.original.name}</p>
          <p className="text-sm text-muted-foreground">
            {row.original.mobile} {row.original.email ? `· ${row.original.email}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "customerType",
      accessorFn: (customer) => getCustomerType(customer),
      header: "Type",
      cell: ({ row }) => (
        <Badge variant={getCustomerType(row.original) === "B2B" ? "default" : "secondary"}>
          {getCustomerType(row.original)}
        </Badge>
      ),
    },
    {
      accessorKey: "gstin",
      header: "GSTIN",
      cell: ({ row }) => (
        <span className="font-mono text-sm">{row.original.gstin || "Retail / B2C"}</span>
      ),
    },
    {
      id: "credit",
      header: "Credit Facility",
      cell: ({ row }) =>
        row.original.creditEnabled ? (
          <Badge variant="default">
            Limit: {formatCurrency(row.original.creditLimit, cur)}
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">Disabled</span>
        ),
    },
    {
      accessorKey: "outstandingBalance",
      header: "Outstanding Due",
      cell: ({ row }) => (
        <span
          className={`tabular-nums text-[15px] font-bold ${
            row.original.outstandingBalance > 0 ? "text-amber-600" : "text-emerald-600"
          }`}
        >
          {formatCurrency(row.original.outstandingBalance, cur)}
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge variant={row.original.status === "ACTIVE" ? "success" : "danger"}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1">
          <Link href={`/customers/history?customer=${row.original.id}`}>
            <Button variant="ghost" size="xs">
              <Eye className="h-3.5 w-3.5" />
              History
            </Button>
          </Link>
          {row.original.outstandingBalance > 0 && hasPermission("customers.manage") && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setPayTarget(row.original);
                setPayAmount(row.original.outstandingBalance);
                setPayRef("");
              }}
            >
              <IndianRupee className="h-3.5 w-3.5" />
              Collect Due
            </Button>
          )}
          {hasPermission("customers.manage") && (
            <>
              <Button variant="outline" size="xs" onClick={() => setEditing(row.original)}>
                <Edit className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  if (DATA_MODE === "api") {
                    void apiRegistry.customers.setStatus(row.original.id, row.original.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")
                      .then((updated) => usePosStore.setState((state) => ({ customers: state.customers.map((customer) => customer.id === updated.id ? updated : customer) })))
                      .then(() => toast.success("Customer status updated"))
                      .catch((error) => toast.error(error instanceof Error ? error.message : "Unable to update customer status"));
                  } else {
                    toggleCustomerStatus(row.original.id);
                    toast.success("Customer status updated");
                  }
                }}
              >
                <Power className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <PermissionGuard permission="customers.view">
      <div className="space-y-5">
        <PageHeader
          title="Customer Directory"
          description="Manage registered retail & B2B customers, credit billing limits, and outstanding balances."
          breadcrumbs={[{ label: "Customers" }]}
          actions={
            hasPermission("customers.manage") && (
              <Link href="/customers/new">
                <Button size="sm">
                  <Plus className="h-3.5 w-3.5" />
                  Add Customer
                </Button>
              </Link>
            )
          }
        />

        {isLoading && customers.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Loading customers from server...
          </div>
        ) : (
        <DataTable
          columns={columns}
          data={filteredCustomers}
          searchPlaceholder="Search customer by name, mobile, or GSTIN..."
          toolbarExtras={
            <div className="flex flex-wrap gap-1" role="group" aria-label="Customer type filter">
              {(
                [
                  ["ALL", "All Customers"],
                  ["B2B", "B2B"],
                  ["B2C", "B2C"],
                ] as const
              ).map(([type, label]) => (
                <Button
                  key={type}
                  type="button"
                  size="xs"
                  variant={customerTypeFilter === type ? "secondary" : "ghost"}
                  aria-pressed={customerTypeFilter === type}
                  onClick={() => setCustomerTypeFilter(type)}
                >
                  {label}
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums">
                    {customerCounts[type]}
                  </span>
                </Button>
              ))}
            </div>
          }
        />
        )}

        <Modal
          open={Boolean(editing)}
          onClose={() => setEditing(null)}
          title={`Edit Customer — ${editing?.name || ""}`}
          size="lg"
        >
          {editing && (
            <CustomerForm
              initialCustomer={editing}
              onSuccess={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          )}
        </Modal>

        <Modal
          open={Boolean(payTarget)}
          onClose={() => setPayTarget(null)}
          title={`Collect Credit Payment — ${payTarget?.name || ""}`}
          size="sm"
        >
          {payTarget && (
            <form onSubmit={handleCollectCredit} className="space-y-4">
              <div className="space-y-1.5">
                <Label requiredMark>Amount Received ({cur})</Label>
                <Input
                  type="number"
                  step="0.01"
                  max={payTarget.outstandingBalance}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label requiredMark>Payment Method</Label>
                <Select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(e.target.value as Exclude<PaymentMethod, "SPLIT" | "CREDIT">)
                  }
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="GOOGLE_PAY">Google Pay</option>
                  <option value="PHONEPE">PhonePe</option>
                  <option value="CARD">Card</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Reference</Label>
                <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isCollecting}>Record Collection</Button>
              </div>
            </form>
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
