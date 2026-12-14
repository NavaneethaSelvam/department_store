"use client";

import * as React from "react";
import Link from "next/link";
import { Barcode, CheckCircle2, Printer, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { BarcodeStandard } from "@/types";
import { getSellableItems } from "@/utils/barcode";
import { formatCurrency } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { BarcodeRenderer } from "@/components/shared/BarcodeRenderer";
import { ManagerAuthModal } from "@/components/shared/ConfirmDialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

export default function GenerateBarcodePage() {
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const hasPermission = usePosStore((s) => s.hasPermission);
  const assignOrRegenerateBarcode = usePosStore((s) => s.assignOrRegenerateBarcode);

  const sellables = React.useMemo(() => getSellableItems(products), [products]);
  const [selectedKey, setSelectedKey] = React.useState(sellables[0]?.key || "");
  const [standard, setStandard] = React.useState<BarcodeStandard>("CODE128");
  const [manualBarcode, setManualBarcode] = React.useState("");
  const [authModalOpen, setAuthModalOpen] = React.useState(false);

  const selectedItem = sellables.find((s) => s.key === selectedKey) || sellables[0];

  React.useEffect(() => {
    if (selectedItem) {
      setStandard(selectedItem.barcodeType);
      setManualBarcode(selectedItem.barcode);
    }
  }, [selectedItem]);

  const handleAssignManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    if (selectedItem.barcode && selectedItem.barcode !== manualBarcode.trim()) {
      setAuthModalOpen(true);
      return;
    }
    if (DATA_MODE === "api") {
      try {
        const res = await apiRegistry.barcodes.assign({
          productId: selectedItem.productId,
          variantId: selectedItem.variantId,
          barcode: manualBarcode.trim() || undefined,
          barcodeType: standard,
          isRegeneration: false,
        });
        setManualBarcode(res.barcode);
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Barcode ${res.barcode} assigned`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to assign barcode");
      }
      return;
    }
    const res = assignOrRegenerateBarcode({
      productId: selectedItem.productId,
      variantId: selectedItem.variantId,
      barcode: manualBarcode,
      barcodeType: standard,
      isRegeneration: false,
    });
    if (res.ok) toast.success(`Barcode ${res.data} assigned`);
    else toast.error(res.error);
  };

  const handleAutoGenerate = async () => {
    if (!selectedItem) return;
    if (selectedItem.barcode) {
      setManualBarcode("");
      setStandard("CODE128");
      setAuthModalOpen(true);
      return;
    }
    if (DATA_MODE === "api") {
      try {
        const res = await apiRegistry.barcodes.assign({
          productId: selectedItem.productId,
          variantId: selectedItem.variantId,
          barcodeType: "CODE128",
          isRegeneration: false,
        });
        setManualBarcode(res.barcode);
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Generated Code 128 barcode: ${res.barcode}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to generate barcode");
      }
      return;
    }
    const res = assignOrRegenerateBarcode({
      productId: selectedItem.productId,
      variantId: selectedItem.variantId,
      barcodeType: "CODE128",
      isRegeneration: false,
    });
    if (res.ok && res.data) {
      setManualBarcode(res.data);
      toast.success(`Generated Code 128 barcode: ${res.data}`);
    } else {
      toast.error(res.error);
    }
  };

  const handleAuthorizedRegenerate = async (authorizerName: string) => {
    if (!selectedItem) return;
    if (DATA_MODE === "api") {
      try {
        const res = await apiRegistry.barcodes.assign({
          productId: selectedItem.productId,
          variantId: selectedItem.variantId,
          barcode: manualBarcode.trim() || undefined,
          barcodeType: manualBarcode.trim() ? standard : "CODE128",
          isRegeneration: true,
        });
        setManualBarcode(res.barcode);
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Barcode regenerated: ${res.barcode} (Authorized by ${authorizerName})`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to regenerate barcode");
      }
      return;
    }
    const res = assignOrRegenerateBarcode({
      productId: selectedItem.productId,
      variantId: selectedItem.variantId,
      barcode: manualBarcode || undefined,
      barcodeType: manualBarcode ? standard : "CODE128",
      isRegeneration: true,
      authorizedBy: authorizerName,
    });
    if (res.ok && res.data) {
      setManualBarcode(res.data);
      toast.success(`Barcode regenerated: ${res.data} (Authorized by ${authorizerName})`);
    } else {
      toast.error(res.error);
    }
  };

  return (
    <PermissionGuard permission="barcode.generate">
      <div className="space-y-5">
        <PageHeader
          title="Barcode Generation & Assignment"
          description="Generate internal Code 128 barcodes or register licensed EAN-13 / EAN-8 barcodes for active products and variants."
          breadcrumbs={[{ label: "Barcode Management" }, { label: "Generate Barcode" }]}
          actions={
            <div className="flex gap-2">
              <Link href="/barcode/bulk">
                <Button variant="outline" size="sm">
                  Bulk Generation
                </Button>
              </Link>
              <Link href="/barcode/print">
                <Button size="sm">
                  <Printer className="h-3.5 w-3.5" />
                  Print Labels
                </Button>
              </Link>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Assign or Register Barcode</CardTitle>
              <CardDescription>
                One barcode identifies exactly one active sellable product or variant. Code 128 is used for internal store labeling; GS1 EAN-13/EAN-8 should match licensed packaging.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAssignManual} className="space-y-4">
                <div className="space-y-1.5">
                  <Label requiredMark>Select Product / Sellable Variant</Label>
                  <Select value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)}>
                    {sellables.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.name} {s.variantLabel ? `(${s.variantLabel})` : ""} — SKU: {s.sku} [
                        {s.barcode || "No Barcode"}]
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label requiredMark>Barcode Standard</Label>
                    <Select
                      value={standard}
                      onChange={(e) => setStandard(e.target.value as BarcodeStandard)}
                    >
                      <option value="CODE128">Code 128 (Internal Store Barcode)</option>
                      <option value="EAN13">EAN-13 (13-Digit Retail Barcode)</option>
                      <option value="EAN8">EAN-8 (8-Digit Compact Barcode)</option>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label requiredMark>Barcode Value</Label>
                    <Input
                      value={manualBarcode}
                      onChange={(e) => setManualBarcode(e.target.value)}
                      className="font-mono"
                      placeholder="Enter or scan existing barcode..."
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Button type="submit">
                    <CheckCircle2 className="h-4 w-4" />
                    {selectedItem?.barcode ? "Update / Register Barcode" : "Assign Barcode"}
                  </Button>
                  {hasPermission("barcode.regenerate") || !selectedItem?.barcode ? (
                    <Button type="button" variant="outline" onClick={handleAutoGenerate}>
                      {selectedItem?.barcode ? (
                        <>
                          <RefreshCw className="h-4 w-4" />
                          Regenerate New Code 128
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          Auto-Generate Code 128
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Barcode className="h-4 w-4 text-primary" />
                Live Barcode Preview
              </CardTitle>
              <CardDescription>{selectedItem?.name}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex min-h-[110px] items-center justify-center rounded-md border border-border bg-white p-4">
                <BarcodeRenderer value={manualBarcode} format={standard} height={54} />
              </div>

              {selectedItem && (
                <div className="space-y-2 rounded-md bg-muted/40 p-3.5 text-[15px]">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">SKU</span>
                    <span className="font-mono font-semibold">{selectedItem.sku}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Selling Price</span>
                    <span className="font-semibold">
                      {formatCurrency(selectedItem.sellingPrice, settings.currencySymbol)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">Status</span>
                    <Badge variant={selectedItem.status === "ACTIVE" ? "success" : "danger"}>
                      {selectedItem.status}
                    </Badge>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <ManagerAuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthorized={handleAuthorizedRegenerate}
          title="Authorize Barcode Regeneration"
          description="Replacing an existing product barcode invalidates previously printed stickers. Supervisor authorization is required and logged."
        />
      </div>
    </PermissionGuard>
  );
}
