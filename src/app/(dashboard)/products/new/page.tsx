"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { ProductForm } from "@/components/products/ProductForm";

export default function AddProductPage() {
  const router = useRouter();

  return (
    <PermissionGuard permission="products.create">
      <div className="space-y-5">
        <PageHeader
          title="Add New Product"
          description="Create a new retail product with automatic Code 128 barcode assignment or variants."
          breadcrumbs={[
            { label: "Products", href: "/products" },
            { label: "Add Product" },
          ]}
        />
        <ProductForm
          onSuccess={() => router.push("/products")}
          onCancel={() => router.push("/products")}
        />
      </div>
    </PermissionGuard>
  );
}
