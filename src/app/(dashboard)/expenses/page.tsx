"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Download, Edit, Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { Expense, ExpenseCategory } from "@/types";
import { EXPENSE_CATEGORIES, PAYMENT_METHOD_LABELS } from "@/constants";
import { expenseSchema } from "@/schemas";
import { formatCurrency, formatDate, round2 } from "@/utils/format";
import { exportToExcel } from "@/utils/export";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { StatCard } from "@/components/shared/StatCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type ExpenseForm = z.infer<typeof expenseSchema>;

export default function ExpensesPage() {
  const expenses = usePosStore((s) => s.expenses);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const saveExpense = usePosStore((s) => s.saveExpense);
  const deleteExpense = usePosStore((s) => s.deleteExpense);

  const cur = settings.currencySymbol;
  const [catFilter, setCatFilter] = React.useState<"ALL" | ExpenseCategory>("ALL");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Expense | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      category: "Electricity",
      description: "",
      amount: 0,
      paymentMethod: "CASH",
      date: new Date().toISOString().split("T")[0],
      referenceNumber: "",
      notes: "",
    },
  });

  const filtered = React.useMemo(() => {
    return expenses.filter((e) => {
      if (catFilter !== "ALL" && e.category !== catFilter) return false;
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      return true;
    });
  }, [expenses, catFilter, fromDate, toDate]);

  const totalFiltered = round2(filtered.reduce((s, e) => s + e.amount, 0));

  const openNew = () => {
    setEditing(null);
    reset({
      category: "Electricity",
      description: "",
      amount: 0,
      paymentMethod: "CASH",
      date: new Date().toISOString().split("T")[0],
      referenceNumber: "",
      notes: "",
    });
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    reset({
      category: exp.category,
      description: exp.description,
      amount: exp.amount,
      paymentMethod: exp.paymentMethod,
      date: exp.date,
      referenceNumber: exp.referenceNumber || "",
      notes: exp.notes || "",
    });
    setModalOpen(true);
  };

  const onSubmit = (values: ExpenseForm) => {
    const res = saveExpense({
      id: editing?.id,
      ...values,
      referenceNumber: values.referenceNumber || undefined,
      notes: values.notes || undefined,
    });
    if (res.ok) {
      toast.success(editing ? "Expense updated" : "Expense recorded");
      setModalOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<Expense>[] = [
    {
      accessorKey: "date",
      header: "Date",
      cell: ({ row }) => <span className="text-sm">{formatDate(row.original.date)}</span>,
    },
    {
      accessorKey: "category",
      header: "Category",
      cell: ({ row }) => <Badge variant="secondary">{row.original.category}</Badge>,
    },
    {
      accessorKey: "description",
      header: "Description",
      cell: ({ row }) => (
        <div>
          <p className="text-[15px] font-medium">{row.original.description}</p>
          {row.original.notes && (
            <p className="text-sm text-muted-foreground">{row.original.notes}</p>
          )}
        </div>
      ),
    },
    {
      accessorKey: "paymentMethod",
      header: "Method",
      cell: ({ row }) => (
        <span className="text-sm">{PAYMENT_METHOD_LABELS[row.original.paymentMethod]}</span>
      ),
    },
    {
      accessorKey: "referenceNumber",
      header: "Ref No",
      cell: ({ row }) => (
        <span className="font-mono text-sm">{row.original.referenceNumber || "-"}</span>
      ),
    },
    {
      accessorKey: "amount",
      header: "Amount",
      cell: ({ row }) => (
        <span className="font-bold tabular-nums">{formatCurrency(row.original.amount, cur)}</span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) =>
        hasPermission("expenses.manage") ? (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="xs" onClick={() => openEdit(row.original)}>
              <Edit className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                deleteExpense(row.original.id);
                toast.info("Expense deleted");
              }}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const handleExport = () => {
    exportToExcel(
      filtered.map((e) => ({
        Date: e.date,
        Category: e.category,
        Description: e.description,
        Amount: e.amount,
        "Payment Method": PAYMENT_METHOD_LABELS[e.paymentMethod],
        "Reference No": e.referenceNumber || "",
        Notes: e.notes || "",
        "Recorded By": e.recordedBy,
      })),
      "store-expenses",
      "Expenses"
    );
    toast.success("Exported expenses to Excel");
  };

  return (
    <PermissionGuard permission="expenses.view">
      <div className="space-y-5">
        <PageHeader
          title="Expense Management"
          description="Record and categorize daily store operational expenses (electricity, rent, salaries, freight, maintenance)."
          breadcrumbs={[{ label: "Expense Management" }]}
          actions={
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-3.5 w-3.5" />
                Export Excel
              </Button>
              {hasPermission("expenses.manage") && (
                <Button size="sm" onClick={openNew}>
                  <Plus className="h-3.5 w-3.5" />
                  Record Expense
                </Button>
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title="Filtered Expenses Total"
            value={formatCurrency(totalFiltered, cur)}
            subtitle={`${filtered.length} expense voucher(s)`}
            icon={<Wallet className="h-5 w-5" />}
            tone="rose"
          />
          <StatCard
            title="Total All-Time Expenses"
            value={formatCurrency(
              expenses.reduce((s, e) => s + e.amount, 0),
              cur
            )}
            subtitle={`${expenses.length} total entries`}
            icon={<Wallet className="h-5 w-5" />}
            tone="slate"
          />
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search expenses by description or reference..."
          toolbarExtras={
            <div className="flex flex-wrap gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-44"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-44"
              />
              <Select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as "ALL" | ExpenseCategory)}
                className="w-48"
              >
                <option value="ALL">All Categories</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          }
        />

        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editing ? "Edit Expense Entry" : "Record New Expense"}
        >
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label requiredMark>Expense Category</Label>
                <Select {...register("category")}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label requiredMark>Date</Label>
                <Input type="date" {...register("date")} />
              </div>
            </div>

            <div className="space-y-2">
              <Label requiredMark>Description</Label>
              <Input {...register("description")} placeholder="e.g., Store Electricity Bill" />
              {errors.description && (
                <p className="text-sm font-medium text-destructive">{errors.description.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label requiredMark>Amount ({cur})</Label>
                <Input type="number" step="0.01" {...register("amount")} />
                {errors.amount && (
                  <p className="text-sm font-medium text-destructive">{errors.amount.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label requiredMark>Payment Method</Label>
                <Select {...register("paymentMethod")}>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="GOOGLE_PAY">Google Pay</option>
                  <option value="PHONEPE">PhonePe</option>
                  <option value="CARD">Card</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Reference Number</Label>
                <Input {...register("referenceNumber")} placeholder="Voucher / Ref" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Textarea {...register("notes")} />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editing ? "Update Expense" : "Save Expense"}</Button>
            </div>
          </form>
        </Modal>
      </div>
    </PermissionGuard>
  );
}
