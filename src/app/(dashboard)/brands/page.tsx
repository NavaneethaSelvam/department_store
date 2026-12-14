"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Edit, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { Brand, EntityStatus } from "@/types";
import { brandSchema } from "@/schemas";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

type BrandForm = z.infer<typeof brandSchema>;

export default function BrandsPage() {
  const brands = usePosStore((s) => s.brands);
  const products = usePosStore((s) => s.products);
  const saveBrand = usePosStore((s) => s.saveBrand);
  const toggleBrandStatus = usePosStore((s) => s.toggleBrandStatus);

  const [statusFilter, setStatusFilter] = React.useState<"ALL" | EntityStatus>("ALL");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Brand | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BrandForm>({
    resolver: zodResolver(brandSchema),
    defaultValues: { name: "", description: "", status: "ACTIVE" },
  });

  const filtered = React.useMemo(
    () => brands.filter((b) => (statusFilter === "ALL" ? true : b.status === statusFilter)),
    [brands, statusFilter]
  );

  const openNew = () => {
    setEditing(null);
    reset({ name: "", description: "", status: "ACTIVE" });
    setModalOpen(true);
  };

  const openEdit = (b: Brand) => {
    setEditing(b);
    reset({ name: b.name, description: b.description || "", status: b.status });
    setModalOpen(true);
  };

  const onSubmit = async (values: BrandForm) => {
    if (DATA_MODE === "api") {
      try {
        const saved = editing
          ? await apiRegistry.brands.update(editing.id, values)
          : await apiRegistry.brands.create(values);
        usePosStore.setState((state) => ({
          brands: editing
            ? state.brands.map((b) => (b.id === editing.id ? { ...b, ...saved } : b))
            : [...state.brands, saved],
        }));
        toast.success(editing ? "Brand updated" : "Brand created");
        setModalOpen(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to save brand");
      }
      return;
    }
    const res = saveBrand({ id: editing?.id, ...values });
    if (res.ok) {
      toast.success(editing ? "Brand updated" : "Brand created");
      setModalOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<Brand>[] = [
    {
      accessorKey: "name",
      header: "Brand Name",
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-foreground">{row.original.name}</p>
          {row.original.description && (
            <p className="text-sm text-muted-foreground">{row.original.description}</p>
          )}
        </div>
      ),
    },
    {
      id: "productCount",
      header: "Linked Products",
      cell: ({ row }) => (
        <span className="tabular-nums font-medium">
          {products.filter((p) => p.brandId === row.original.id).length}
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
          <Button variant="outline" size="xs" onClick={() => openEdit(row.original)}>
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
                  const saved = await apiRegistry.brands.update(row.original.id, { status: nextStatus });
                  usePosStore.setState((state) => ({
                    brands: state.brands.map((b) => (b.id === row.original.id ? { ...b, ...saved } : b)),
                  }));
                  toast.success("Brand status updated");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Unable to update brand");
                }
                return;
              }
              toggleBrandStatus(row.original.id);
              toast.success("Brand status updated");
            }}
          >
            <Power className="h-3.5 w-3.5" />
            {row.original.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <PermissionGuard permission="brands.manage">
      <div className="space-y-5">
        <PageHeader
          title="Brand Management"
          description="Manage product manufacturers and retail brands. Inactive brands cannot be linked to new products."
          breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Brands" }]}
          actions={
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              Add Brand
            </Button>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search brands..."
          toolbarExtras={
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | EntityStatus)}
              className="w-36"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </Select>
          }
        />

        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editing ? "Edit Brand" : "Add New Brand"}
        >
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label requiredMark>Brand Name</Label>
              <Input {...register("name")} placeholder="e.g., Hindustan Unilever" />
              {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea {...register("description")} placeholder="Optional brand notes" />
            </div>
            <div className="space-y-2">
              <Label requiredMark>Status</Label>
              <Select {...register("status")}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editing ? "Save Changes" : "Create Brand"}</Button>
            </div>
          </form>
        </Modal>
      </div>
    </PermissionGuard>
  );
}
