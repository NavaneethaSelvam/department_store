"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Printer, Search, ShoppingCart } from "lucide-react";
import { usePosStore } from "@/store/usePosStore";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { BarcodeRenderer } from "@/components/shared/BarcodeRenderer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function BarcodeSearchContent() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") || "";
  const products = usePosStore((s) => s.products);
  const categories = usePosStore((s) => s.categories);
  const brands = usePosStore((s) => s.brands);
  const settings = usePosStore((s) => s.settings);

  const [query, setQuery] = React.useState(initialQ);
  const sellables = React.useMemo(() => getSellableItems(products), [products]);

  const matches = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sellables.slice(0, 6);
    return sellables.filter(
      (s) =>
        s.barcode.toLowerCase().includes(q) ||
        s.sku.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q)
    );
  }, [query, sellables]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Barcode Search & Lookup"
        description="Scan a USB barcode scanner or type a barcode number / SKU to inspect product pricing, stock, and label preview."
        breadcrumbs={[
          { label: "Barcode Management", href: "/barcode" },
          { label: "Barcode Search" },
        ]}
      />

      <Card>
        <CardContent className="p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Scan barcode here (e.g. DZ10045001) or search SKU / product name..."
              className="pl-9 font-mono"
              autoFocus
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {matches.map((item) => {
          const cat = categories.find((c) => c.id === item.categoryId);
          const brand = brands.find((b) => b.id === item.brandId);
          return (
            <Card key={item.key}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{item.name}</CardTitle>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {item.variantLabel ? `${item.variantLabel} · ` : ""}
                      {cat?.name} · {brand?.name}
                    </p>
                  </div>
                  <Badge variant={item.status === "ACTIVE" ? "success" : "danger"}>
                    {item.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <div className="flex justify-center rounded border border-border bg-white p-2.5">
                  <BarcodeRenderer value={item.barcode} format={item.barcodeType} height={40} />
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-[15px]">
                  <div>
                    <span className="text-muted-foreground">SKU:</span>{" "}
                    <span className="font-mono font-semibold">{item.sku}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Stock:</span>{" "}
                    <span className="font-semibold">
                      {item.currentStock} {item.unit}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Selling:</span>{" "}
                    <span className="font-semibold">
                      {formatCurrency(item.sellingPrice, settings.currencySymbol)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">MRP:</span>{" "}
                    <span>{formatCurrency(item.mrp, settings.currencySymbol)}</span>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <Link href={`/barcode/print?key=${encodeURIComponent(item.key)}`} className="flex-1">
                    <Button variant="outline" size="xs" className="w-full">
                      <Printer className="h-3.5 w-3.5" />
                      Print Label
                    </Button>
                  </Link>
                  <Link href="/pos" className="flex-1">
                    <Button size="xs" className="w-full">
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Bill in POS
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export default function BarcodeSearchPage() {
  return (
    <PermissionGuard permission="barcode.generate">
      <React.Suspense fallback={<div className="p-6 text-base text-muted-foreground">Loading barcode lookup...</div>}>
        <BarcodeSearchContent />
      </React.Suspense>
    </PermissionGuard>
  );
}
