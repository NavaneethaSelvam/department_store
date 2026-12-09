"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { SupplierForm } from "@/components/suppliers/SupplierForm";
import { Card, CardContent } from "@/components/ui/card";

export default function AddSupplierPage() {
  const router = useRouter();

  return (
    <PermissionGuard permission="suppliers.manage">
      <div className="space-y-5">
        <PageHeader
          title="Register New Supplier"
          description="Add a wholesale supplier or distributor for purchase billing and payables tracking."
          breadcrumbs={[
            { label: "Suppliers", href: "/suppliers" },
            { label: "Add Supplier" },
          ]}
        />
        <Card>
          <CardContent className="p-5">
            <SupplierForm
              onSuccess={() => router.push("/suppliers")}
              onCancel={() => router.push("/suppliers")}
            />
          </CardContent>
        </Card>
      </div>
    </PermissionGuard>
  );
}
