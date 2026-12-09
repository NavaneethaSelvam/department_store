"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { Card, CardContent } from "@/components/ui/card";

export default function AddCustomerPage() {
  const router = useRouter();

  return (
    <PermissionGuard permission="customers.manage">
      <div className="space-y-5">
        <PageHeader
          title="Add New Customer"
          description="Register a retail or B2B customer for invoice tracking and authorized credit sales."
          breadcrumbs={[
            { label: "Customers", href: "/customers" },
            { label: "Add Customer" },
          ]}
        />
        <Card>
          <CardContent className="p-5">
            <CustomerForm
              onSuccess={() => router.push("/customers")}
              onCancel={() => router.push("/customers")}
            />
          </CardContent>
        </Card>
      </div>
    </PermissionGuard>
  );
}
