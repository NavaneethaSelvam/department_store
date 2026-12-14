"use client";

import * as React from "react";
import Link from "next/link";
import { ColumnDef } from "@tanstack/react-table";
import { Edit, Eye, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { Supplier } from "@/types";
import { formatCurrency } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { SupplierForm } from "@/components/suppliers/SupplierForm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

export default function SuppliersPage() {
  const suppliers = usePosStore((s) => s.suppliers);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const toggleSupplierStatus = usePosStore((s) => s.toggleSupplierStatus);

  const [editing, setEditing] = React.useState<Supplier | null>(null);
  const cur = settings.currencySymbol;

  const columns: ColumnDef<Supplier>[] = [
    {
      accessorKey: "name",
      header: "Supplier",
      cell: ({ row }) => (
        <div>
          <p className="text-[15px] font-semibold text-foreground">{row.original.name}</p>
          <p className="text-sm text-muted-foreground">
            Contact: {row.original.contactPerson} · {row.original.mobile}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "gstin",
      header: "GSTIN",
      cell: ({ row }) => (
        <span className="font-mono text-sm">{row.original.gstin || "Unregistered"}</span>
      ),
    },
    {
      accessorKey: "openingBalance",
      header: "Opening Bal",
      cell: ({ row }) => (
        <span className="tabular-nums text-[15px]">
          {formatCurrency(row.original.openingBalance, cur)}
        </span>
      ),
    },
    {
      accessorKey: "outstandingBalance",
      header: "Outstanding",
      cell: ({ row }) => (
        <span
          className={`tabular-nums text-[15px] font-bold ${
            row.original.outstandingBalance > 0 ? "text-rose-600" : "text-emerald-600"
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
        <div className="flex items-center gap-1.5">
          <Link href={`/suppliers/history?supplier=${row.original.id}`}>
            <Button variant="ghost" size="xs">
              <Eye className="h-3.5 w-3.5" />
              History
            </Button>
          </Link>
          {hasPermission("suppliers.manage") && (
            <>
              <Button variant="outline" size="xs" onClick={() => setEditing(row.original)}>
                <Edit className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={async () => {
                  if (DATA_MODE === "api") {
                    try {
                      const nextStatus = row.original.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
                      const saved = await apiRegistry.suppliers.setStatus(row.original.id, nextStatus);
                      usePosStore.setState((state) => ({
                        suppliers: state.suppliers.map((s) => (s.id === row.original.id ? { ...s, ...saved } : s)),
                      }));
                      toast.success("Supplier status updated");
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Unable to update supplier status");
                    }
                    return;
                  }
                  toggleSupplierStatus(row.original.id);
                  toast.success("Supplier status updated");
                }}
              >
                <Power className="h-3.5 w-3.5" />
                {row.original.status === "ACTIVE" ? "Deactivate" : "Activate"}
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <PermissionGuard permission="suppliers.view">
      <div className="space-y-5">
        <PageHeader
          title="Supplier Management"
          description="Manage wholesale vendors, GSTIN records, opening & outstanding payable balances."
          breadcrumbs={[{ label: "Suppliers" }]}
          actions={
            hasPermission("suppliers.manage") && (
              <Link href="/suppliers/new">
                <Button size="sm">
                  <Plus className="h-3.5 w-3.5" />
                  Add Supplier
                </Button>
              </Link>
            )
          }
        />

        <DataTable
          columns={columns}
          data={suppliers}
          searchPlaceholder="Search supplier by name, mobile, or GSTIN..."
        />

        <Modal
          open={Boolean(editing)}
          onClose={() => setEditing(null)}
          title={`Edit Supplier — ${editing?.name || ""}`}
          size="lg"
        >
          {editing && (
            <SupplierForm
              initialSupplier={editing}
              onSuccess={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
