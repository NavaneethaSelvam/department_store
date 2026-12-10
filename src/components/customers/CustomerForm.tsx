"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { customerSchema } from "@/schemas";
import { usePosStore } from "@/store/usePosStore";
import { Customer } from "@/types";
import { getCustomerType } from "@/utils/customer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type CustomerValues = z.infer<typeof customerSchema>;

export function CustomerForm({
  initialCustomer,
  onSuccess,
  onCancel,
}: {
  initialCustomer?: Customer | null;
  onSuccess: (c: Customer) => void;
  onCancel?: () => void;
}) {
  const saveCustomer = usePosStore((s) => s.saveCustomer);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CustomerValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: initialCustomer
      ? {
          name: initialCustomer.name,
          mobile: initialCustomer.mobile,
          customerType: getCustomerType(initialCustomer),
          email: initialCustomer.email || "",
          address: initialCustomer.address || "",
          gstin: initialCustomer.gstin || "",
          creditEnabled: initialCustomer.creditEnabled,
          creditLimit: initialCustomer.creditLimit,
          status: initialCustomer.status,
        }
      : {
          name: "",
          mobile: "",
          customerType: "B2C",
          email: "",
          address: "",
          gstin: "",
          creditEnabled: false,
          creditLimit: 0,
          status: "ACTIVE",
        },
  });

  const creditEnabled = watch("creditEnabled");

  const onSubmit = (values: CustomerValues) => {
    const res = saveCustomer({
      id: initialCustomer?.id,
      ...values,
      email: values.email || undefined,
      address: values.address || undefined,
      gstin: values.gstin || undefined,
      creditLimit: values.creditEnabled ? values.creditLimit : 0,
    });
    if (res.ok && res.data) {
      toast.success(initialCustomer ? "Customer updated" : "Customer added");
      onSuccess(res.data);
    } else {
      toast.error(res.error);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label requiredMark>Customer Name</Label>
          <Input {...register("name")} placeholder="e.g., Lakshmi Narayanan" />
          {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
        </div>
        <div className="space-y-2">
          <Label requiredMark>Mobile Number</Label>
          <Input {...register("mobile")} maxLength={10} placeholder="10-digit mobile" />
          {errors.mobile && <p className="text-sm font-medium text-destructive">{errors.mobile.message}</p>}
        </div>
        <div className="space-y-2">
          <Label requiredMark>Customer Type</Label>
          <Select {...register("customerType")}>
            <option value="B2B">B2B — Business</option>
            <option value="B2C">B2C — Individual</option>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Email (Optional)</Label>
          <Input type="email" {...register("email")} placeholder="customer@email.com" />
          {errors.email && <p className="text-sm font-medium text-destructive">{errors.email.message}</p>}
        </div>
        <div className="space-y-2">
          <Label>GSTIN (Optional, for B2B billing)</Label>
          <Input {...register("gstin")} maxLength={15} placeholder="33AABCR5512H1Z1" />
          {errors.gstin && <p className="text-sm font-medium text-destructive">{errors.gstin.message}</p>}
        </div>
      </div>

      <div className="space-y-2">
        <Label>Address (Optional)</Label>
        <Textarea {...register("address")} placeholder="Customer billing address..." />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-md border border-border bg-muted/20 p-4 sm:grid-cols-3">
        <div className="flex items-center gap-2.5">
          <Switch
            checked={creditEnabled}
            onCheckedChange={(v) => setValue("creditEnabled", v)}
            label="Enable credit sales"
          />
          <span className="text-[15px] font-medium">Enable Credit Billing</span>
        </div>
        {creditEnabled && (
          <div className="space-y-1.5">
            <Label>Credit Limit</Label>
            <Input type="number" min={0} {...register("creditLimit")} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select {...register("status")}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit">{initialCustomer ? "Update Customer" : "Save Customer"}</Button>
      </div>
    </form>
  );
}
