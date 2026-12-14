"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { supplierSchema } from "@/schemas";
import { usePosStore } from "@/store/usePosStore";
import { Supplier } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

type SupplierValues = z.infer<typeof supplierSchema>;

export function SupplierForm({
  initialSupplier,
  onSuccess,
  onCancel,
}: {
  initialSupplier?: Supplier | null;
  onSuccess: (s: Supplier) => void;
  onCancel?: () => void;
}) {
  const saveSupplier = usePosStore((s) => s.saveSupplier);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SupplierValues>({
    resolver: zodResolver(supplierSchema),
    defaultValues: initialSupplier
      ? {
          name: initialSupplier.name,
          contactPerson: initialSupplier.contactPerson,
          mobile: initialSupplier.mobile,
          email: initialSupplier.email || "",
          address: initialSupplier.address,
          gstin: initialSupplier.gstin || "",
          openingBalance: initialSupplier.openingBalance,
          status: initialSupplier.status,
        }
      : {
          name: "",
          contactPerson: "",
          mobile: "",
          email: "",
          address: "",
          gstin: "",
          openingBalance: 0,
          status: "ACTIVE",
        },
  });

  const onSubmit = async (values: SupplierValues) => {
    if (DATA_MODE === "api") {
      try {
        const payload = {
          ...values,
          email: values.email?.trim() || undefined,
          gstin: values.gstin?.trim() || undefined,
          address: values.address?.trim() || undefined,
        };
        const saved = initialSupplier
          ? await apiRegistry.suppliers.update(initialSupplier.id, payload)
          : await apiRegistry.suppliers.create(payload);
        const mapped: Supplier = {
          id: saved.id,
          name: saved.name,
          contactPerson: saved.contactPerson ?? (saved as any).contact_person ?? "",
          mobile: saved.mobile,
          email: saved.email ?? undefined,
          address: saved.address ?? "",
          gstin: saved.gstin ?? undefined,
          openingBalance: Number(saved.openingBalance ?? (saved as any).opening_balance ?? 0),
          outstandingBalance: Number(saved.outstandingBalance ?? (saved as any).outstanding_balance ?? 0),
          status: saved.status,
          createdAt: saved.createdAt ?? (saved as any).created_at ?? new Date().toISOString(),
        };
        usePosStore.setState((state) => ({ suppliers: initialSupplier ? state.suppliers.map((item) => item.id === mapped.id ? mapped : item) : [...state.suppliers, mapped] }));
        toast.success(initialSupplier ? "Supplier updated" : "Supplier registered");
        onSuccess(mapped);
      } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to save supplier"); }
      return;
    }
    const res = saveSupplier({
      id: initialSupplier?.id,
      ...values,
      email: values.email || undefined,
      gstin: values.gstin || undefined,
    });
    if (res.ok && res.data) {
      toast.success(initialSupplier ? "Supplier updated" : "Supplier registered");
      onSuccess(res.data);
    } else {
      toast.error(res.error);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label requiredMark>Supplier / Company Name</Label>
          <Input {...register("name")} placeholder="e.g., Sri Murugan Distributors" />
          {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
        </div>
        <div className="space-y-2">
          <Label requiredMark>Contact Person</Label>
          <Input {...register("contactPerson")} placeholder="e.g., Senthil Nathan" />
          {errors.contactPerson && (
            <p className="text-sm font-medium text-destructive">{errors.contactPerson.message}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label requiredMark>Mobile Number</Label>
          <Input {...register("mobile")} maxLength={10} placeholder="10-digit mobile" />
          {errors.mobile && <p className="text-sm font-medium text-destructive">{errors.mobile.message}</p>}
        </div>
        <div className="space-y-2">
          <Label>Email (Optional)</Label>
          <Input type="email" {...register("email")} placeholder="orders@supplier.in" />
          {errors.email && <p className="text-sm font-medium text-destructive">{errors.email.message}</p>}
        </div>
        <div className="space-y-2">
          <Label>GSTIN (15 chars, Optional)</Label>
          <Input {...register("gstin")} maxLength={15} placeholder="33AABCS1429B1Z2" />
          {errors.gstin && <p className="text-sm font-medium text-destructive">{errors.gstin.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Opening Balance</Label>
            <Input
              type="number"
              step="0.01"
              {...register("openingBalance")}
              disabled={Boolean(initialSupplier)}
            />
          </div>
          <div className="space-y-2">
            <Label requiredMark>Status</Label>
            <Select {...register("status")}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <Label requiredMark>Address</Label>
        <Textarea {...register("address")} placeholder="Full supplier address..." />
        {errors.address && <p className="text-sm font-medium text-destructive">{errors.address.message}</p>}
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit">{initialSupplier ? "Update Supplier" : "Register Supplier"}</Button>
      </div>
    </form>
  );
}
