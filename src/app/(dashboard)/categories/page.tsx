"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Edit, FolderPlus, Plus, Power, Tags } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { Category, EntityStatus } from "@/types";
import { categorySchema } from "@/schemas";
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

type CategoryForm = z.infer<typeof categorySchema>;

export default function CategoriesPage() {
  const categories = usePosStore((s) => s.categories);
  const products = usePosStore((s) => s.products);
  const saveCategory = usePosStore((s) => s.saveCategory);
  const addSubcategory = usePosStore((s) => s.addSubcategory);
  const toggleSubcategoryStatus = usePosStore((s) => s.toggleSubcategoryStatus);
  const toggleCategoryStatus = usePosStore((s) => s.toggleCategoryStatus);

  const [statusFilter, setStatusFilter] = React.useState<"ALL" | EntityStatus>("ALL");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Category | null>(null);
  const [subModalCat, setSubModalCat] = React.useState<Category | null>(null);
  const [newSubName, setNewSubName] = React.useState("");

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CategoryForm>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: "", description: "", status: "ACTIVE" },
  });

  const filtered = React.useMemo(
    () =>
      categories.filter((c) => (statusFilter === "ALL" ? true : c.status === statusFilter)),
    [categories, statusFilter]
  );

  const openNew = () => {
    setEditing(null);
    reset({ name: "", description: "", status: "ACTIVE" });
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    reset({ name: cat.name, description: cat.description || "", status: cat.status });
    setModalOpen(true);
  };

  const onSubmit = async (values: CategoryForm) => {
    if (DATA_MODE === "api") {
      try {
        const saved = editing
          ? await apiRegistry.categories.update(editing.id, values)
          : await apiRegistry.categories.create(values);
        usePosStore.setState((state) => ({
          categories: editing
            ? state.categories.map((item) => item.id === editing.id ? { ...item, ...saved, description: (saved as any).description ?? undefined } : item)
            : [...state.categories, { ...(saved as any), subcategories: (saved as any).subcategories ?? [], createdAt: (saved as any).created_at ?? new Date().toISOString() }],
        }));
        toast.success(editing ? "Category updated" : "Category created");
        setModalOpen(false);
      } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to save category"); }
      return;
    }
    const res = saveCategory({ id: editing?.id, ...values });
    if (res.ok) {
      toast.success(editing ? "Category updated" : "Category created");
      setModalOpen(false);
    } else {
      toast.error(res.error);
    }
  };

  const handleAddSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subModalCat) return;
    if (DATA_MODE === "api") {
      const trimmed = newSubName.trim();
      if (!trimmed) {
        toast.error("Enter subcategory name");
        return;
      }
      if (subModalCat.subcategories.some((sc) => sc.name.toLowerCase() === trimmed.toLowerCase())) {
        toast.error("Subcategory already exists");
        return;
      }
      const nextSubs = [
        ...subModalCat.subcategories,
        {
          id: `SUB-${Date.now()}`,
          name: trimmed,
          categoryId: subModalCat.id,
          status: "ACTIVE" as const,
        },
      ];
      try {
        const saved = await apiRegistry.categories.update(subModalCat.id, { subcategories: nextSubs });
        usePosStore.setState((state) => ({
          categories: state.categories.map((c) => (c.id === subModalCat.id ? { ...c, ...saved, subcategories: saved.subcategories ?? nextSubs } : c)),
        }));
        setSubModalCat((prev) => (prev ? { ...prev, subcategories: saved.subcategories ?? nextSubs } : prev));
        setNewSubName("");
        toast.success("Subcategory added");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to add subcategory");
      }
      return;
    }
    const res = addSubcategory(subModalCat.id, newSubName);
    if (res.ok) {
      toast.success("Subcategory added");
      setNewSubName("");
      // Refresh local reference
      const latest = usePosStore.getState().categories.find((c) => c.id === subModalCat.id);
      if (latest) setSubModalCat(latest);
    } else {
      toast.error(res.error);
    }
  };

  const columns: ColumnDef<Category>[] = [
    {
      accessorKey: "name",
      header: "Category Name",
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
      id: "subcategories",
      header: "Subcategories",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          {row.original.subcategories.length === 0 ? (
            <span className="text-sm text-muted-foreground">None</span>
          ) : (
            row.original.subcategories.map((sc) => (
              <Badge
                key={sc.id}
                variant={sc.status === "ACTIVE" ? "secondary" : "outline"}
              >
                {sc.name}
              </Badge>
            ))
          )}
        </div>
      ),
    },
    {
      id: "productCount",
      header: "Products",
      cell: ({ row }) => (
        <span className="tabular-nums font-medium">
          {products.filter((p) => p.categoryId === row.original.id).length}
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
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => openEdit(row.original)}>
            <Edit className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              setSubModalCat(row.original);
              setNewSubName("");
            }}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Subcategories
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={async () => {
              if (DATA_MODE === "api") {
                try { await apiRegistry.categories.update(row.original.id, { status: row.original.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }); usePosStore.setState((state) => ({ categories: state.categories.map((item) => item.id === row.original.id ? { ...item, status: item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } : item) })); toast.success("Category status updated"); } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to update category"); }
                return;
              }
              toggleCategoryStatus(row.original.id);
              toast.success("Category status updated");
            }}
          >
            <Power className="h-3.5 w-3.5" />
            {row.original.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </Button>
        </div>
      ),
    },
  ];

  const liveSubCat = subModalCat
    ? categories.find((c) => c.id === subModalCat.id) || subModalCat
    : null;

  return (
    <PermissionGuard permission="categories.manage">
      <div className="space-y-5">
        <PageHeader
          title="Category & Subcategory Management"
          description="Organize store inventory into categories and subcategories. Inactive categories cannot be assigned to products."
          breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Categories" }]}
          actions={
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              Add Category
            </Button>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          searchPlaceholder="Search categories..."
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
          title={editing ? "Edit Category" : "Add New Category"}
        >
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label requiredMark>Category Name</Label>
              <Input {...register("name")} placeholder="e.g., Beverages & Snacks" />
              {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea {...register("description")} placeholder="Optional category description" />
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
              <Button type="submit">{editing ? "Save Changes" : "Create Category"}</Button>
            </div>
          </form>
        </Modal>

        <Modal
          open={Boolean(liveSubCat)}
          onClose={() => setSubModalCat(null)}
          title={`Subcategories — ${liveSubCat?.name || ""}`}
          description="Add or toggle subcategories under this category."
        >
          {liveSubCat && (
            <div className="space-y-4">
              <form onSubmit={handleAddSub} className="flex gap-2">
                <Input
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="Enter new subcategory name..."
                />
                <Button type="submit">
                  <Tags className="h-4 w-4" />
                  Add
                </Button>
              </form>

              <div className="divide-y divide-border rounded-md border border-border">
                {liveSubCat.subcategories.length === 0 ? (
                  <p className="p-4 text-center text-sm text-muted-foreground">
                    No subcategories added yet.
                  </p>
                ) : (
                  liveSubCat.subcategories.map((sc) => (
                    <div key={sc.id} className="flex items-center justify-between px-3.5 py-2.5 text-[15px]">
                      <span className="font-medium">{sc.name}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant={sc.status === "ACTIVE" ? "success" : "danger"}>
                          {sc.status}
                        </Badge>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={async () => {
                            if (DATA_MODE === "api") {
                              const nextSubs = liveSubCat.subcategories.map((item) =>
                                item.id === sc.id
                                  ? { ...item, status: item.status === "ACTIVE" ? ("INACTIVE" as const) : ("ACTIVE" as const) }
                                  : item
                              );
                              try {
                                const saved = await apiRegistry.categories.update(liveSubCat.id, { subcategories: nextSubs });
                                usePosStore.setState((state) => ({
                                  categories: state.categories.map((c) =>
                                    c.id === liveSubCat.id ? { ...c, ...saved, subcategories: saved.subcategories ?? nextSubs } : c
                                  ),
                                }));
                                setSubModalCat((prev) => (prev ? { ...prev, subcategories: saved.subcategories ?? nextSubs } : prev));
                                toast.success("Subcategory status updated");
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Unable to update subcategory");
                              }
                              return;
                            }
                            toggleSubcategoryStatus(liveSubCat.id, sc.id);
                          }}
                        >
                          {sc.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </Modal>
      </div>
    </PermissionGuard>
  );
}
