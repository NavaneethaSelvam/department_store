"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Download, Edit, FileSpreadsheet, Plus, Trash2, Wallet, XCircle } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { Expense, ExpenseCategory, ExpenseStatus } from "@/types";
import { EXPENSE_CATEGORIES, PAYMENT_METHOD_LABELS } from "@/constants";
import { expenseSchema } from "@/schemas";
import { formatCurrency, formatDate, round2 } from "@/utils/format";
import { exportToExcel } from "@/utils/export";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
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
  const mockExpenses = usePosStore((s) => s.expenses);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const saveExpense = usePosStore((s) => s.saveExpense);
  const deleteExpense = usePosStore((s) => s.deleteExpense);

  const cur = settings.currencySymbol;
  const [apiExpenses, setApiExpenses] = React.useState<Expense[]>([]);
  const [apiTotalAmount, setApiTotalAmount] = React.useState<number>(0);
  const [categories, setCategories] = React.useState<string[]>([...EXPENSE_CATEGORIES]);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");
  const [submitting, setSubmitting] = React.useState(false);

  const [catFilter, setCatFilter] = React.useState<"ALL" | ExpenseCategory | string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | ExpenseStatus>("ALL");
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

  const loadExpenses = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const [cats, list] = await Promise.all([
        apiRegistry.expenses.categories(),
        apiRegistry.expenses.list({
          category: catFilter === "ALL" ? undefined : catFilter,
          status: statusFilter === "ALL" ? undefined : statusFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          limit: 100,
        }),
      ]);
      if (cats.length > 0) {
        setCategories(cats.filter((c) => c.isActive).map((c) => c.name));
      }
      setApiExpenses(list.items);
      setApiTotalAmount(list.totalAmount);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load expenses");
    } finally {
      setLoading(false);
    }
  }, [catFilter, fromDate, statusFilter, toDate]);

  React.useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const expenses = DATA_MODE === "api" ? apiExpenses : mockExpenses;

  const filtered = React.useMemo(() => {
    if (DATA_MODE === "api") return apiExpenses;
    return mockExpenses.filter((e) => {
      if (catFilter !== "ALL" && e.category !== catFilter) return false;
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      return true;
    });
  }, [apiExpenses, catFilter, fromDate, mockExpenses, toDate]);

  const totalFiltered =
    DATA_MODE === "api" ? apiTotalAmount : round2(filtered.reduce((s, e) => s + e.amount, 0));

  const openNew = () => {
    setEditing(null);
    reset({
      category: (categories[0] as ExpenseCategory) || "Electricity",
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
      category: exp.category as ExpenseCategory,
      description: exp.description,
      amount: exp.amount,
      paymentMethod: exp.paymentMethod,
      date: exp.date,
      referenceNumber: exp.referenceNumber || "",
      notes: exp.notes || "",
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: ExpenseForm) => {
    if (DATA_MODE === "api") {
      setSubmitting(true);
      try {
        if (editing) {
          await apiRegistry.expenses.update(editing.id, {
            category: values.category,
            description: values.description,
            amount: Number(values.amount),
            paymentMethod: values.paymentMethod,
            date: values.date,
            referenceNumber: values.referenceNumber || null,
            notes: values.notes || null,
          });
          toast.success("Expense draft updated");
        } else {
          await apiRegistry.expenses.create({
            category: values.category,
            description: values.description,
            amount: Number(values.amount),
            paymentMethod: values.paymentMethod,
            date: values.date,
            referenceNumber: values.referenceNumber || undefined,
            notes: values.notes || undefined,
          });
          toast.success("Expense recorded as DRAFT");
        }
        setModalOpen(false);
        await loadExpenses();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to save expense");
      } finally {
        setSubmitting(false);
      }
      return;
    }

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

  const handleStatusTransition = async (id: string, nextStatus: "APPROVED" | "POSTED" | "REJECTED") => {
    try {
      await apiRegistry.expenses.setStatus(id, nextStatus);
      toast.success(`Expense marked as ${nextStatus}`);
      await loadExpenses();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update expense status");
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
        <div className="space-y-1">
          <span className="font-bold tabular-nums">{formatCurrency(row.original.amount, cur)}</span>
          {row.original.status && (
            <div>
              <Badge
                variant={
                  row.original.status === "POSTED" || row.original.status === "APPROVED"
                    ? "success"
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
      cell: ({ row }) =>
        hasPermission("expenses.manage") ? (
          <div className="flex flex-wrap items-center gap-1">
            {(!row.original.status || row.original.status === "DRAFT") && (
              <Button variant="outline" size="xs" onClick={() => openEdit(row.original)} title="Edit draft">
                <Edit className="h-3.5 w-3.5" />
              </Button>
            )}
            {DATA_MODE === "api" && row.original.status === "DRAFT" && (
              <>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void handleStatusTransition(row.original.id, "APPROVED")}
                >
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Approve
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => void handleStatusTransition(row.original.id, "REJECTED")}
                >
                  <XCircle className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </>
            )}
            {DATA_MODE === "api" && row.original.status === "APPROVED" && (
              <Button
                variant="success"
                size="xs"
                onClick={() => void handleStatusTransition(row.original.id, "POSTED")}
              >
                Post
              </Button>
            )}
            {DATA_MODE !== "api" && (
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
            )}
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
        Status: e.status || "POSTED",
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

  const handleExportCsv = async () => {
    if (DATA_MODE !== "api") return;
    try {
      await apiRegistry.reports.downloadCsv(
        "expenses",
        {
          category: catFilter === "ALL" ? undefined : catFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
        "expense-report.csv"
      );
      toast.success("Downloaded expenses CSV");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to download CSV");
    }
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
              {DATA_MODE === "api" && (
                <Button variant="outline" size="sm" onClick={() => void handleExportCsv()}>
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  CSV
                </Button>
              )}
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
            title="Approved / Posted Total"
            value={formatCurrency(
              expenses
                .filter((e) => !e.status || e.status === "APPROVED" || e.status === "POSTED")
                .reduce((s, e) => s + e.amount, 0),
              cur
            )}
            subtitle={`${expenses.length} loaded entries`}
            icon={<Wallet className="h-5 w-5" />}
            tone="slate"
          />
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          isLoading={loading && filtered.length === 0}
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
                onChange={(e) => setCatFilter(e.target.value)}
                className="w-48"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              {DATA_MODE === "api" && (
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "ALL" | ExpenseStatus)}
                  className="w-40"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="DRAFT">Draft</option>
                  <option value="APPROVED">Approved</option>
                  <option value="POSTED">Posted</option>
                  <option value="REJECTED">Rejected</option>
                </Select>
              )}
            </div>
          }
        />

        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editing ? "Edit Expense Draft" : "Record New Expense"}
        >
          <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label requiredMark>Expense Category</Label>
                <Select {...register("category")}>
                  {categories.map((c) => (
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
              <Button type="submit" isLoading={submitting} disabled={submitting}>
                {editing ? "Update Expense" : "Save Expense"}
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </PermissionGuard>
  );
}
