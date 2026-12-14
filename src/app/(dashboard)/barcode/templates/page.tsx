"use client";

import * as React from "react";
import { Check, Printer, Wifi } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { LABEL_TEMPLATES } from "@/constants";
import { LabelTemplateSize } from "@/types";
import { printerAdapter } from "@/services/hardware/printerAdapter";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { LabelSheetPreview } from "@/components/barcode/LabelSheetPreview";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

export default function LabelTemplatesPage() {
  const settings = usePosStore((s) => s.settings);
  const products = usePosStore((s) => s.products);
  const updateSettings = usePosStore((s) => s.updateSettings);

  const [testing, setTesting] = React.useState(false);

  const sampleProduct = products[0];

  const persistLabelSetting = async (patch: Partial<typeof settings>, successMsg?: string) => {
    if (DATA_MODE === "api") {
      try {
        const updated = await apiRegistry.settings.update(patch);
        usePosStore.setState((state) => ({ settings: { ...state.settings, ...updated } }));
        if (successMsg) toast.success(successMsg);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to update label settings");
      }
      return;
    }
    updateSettings(patch);
    if (successMsg) toast.success(successMsg);
  };

  const handleSelectTemplate = (tmpl: LabelTemplateSize) => {
    void persistLabelSetting({ defaultLabelSize: tmpl }, `Default label template set to ${LABEL_TEMPLATES[tmpl].label}`);
  };

  const handleTestPrinter = async () => {
    setTesting(true);
    const res = await printerAdapter.testPrinterConnection(
      settings.printerConfig.labelPrinterConnection,
      settings.printerConfig.labelPrinterEndpoint
    );
    setTesting(false);
    if (res.ok) toast.success(res.message);
    else toast.warning(res.message);
  };

  return (
    <PermissionGuard permission="barcode.print">
      <div className="space-y-5">
        <PageHeader
          title="Barcode Label Templates"
          description="Configure sticker dimensions (25×15mm, 40×25mm, 50×30mm), printed fields, and hardware printer adapter."
          breadcrumbs={[
            { label: "Barcode Management", href: "/barcode" },
            { label: "Label Templates" },
          ]}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(Object.keys(LABEL_TEMPLATES) as LabelTemplateSize[]).map((key) => {
            const t = LABEL_TEMPLATES[key];
            const active = settings.defaultLabelSize === key;
            return (
              <Card
                key={key}
                className={active ? "border-primary ring-1 ring-primary" : ""}
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{t.label}</CardTitle>
                    {active && <Badge>Default</Badge>}
                  </div>
                  <CardDescription>{t.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-[15px]">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Dimensions</span>
                    <span className="font-semibold text-foreground">
                      {t.widthMm}mm × {t.heightMm}mm
                    </span>
                  </div>
                  <Button
                    variant={active ? "secondary" : "outline"}
                    size="sm"
                    className="w-full"
                    onClick={() => handleSelectTemplate(key)}
                  >
                    {active ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Selected Default
                      </>
                    ) : (
                      "Set as Default Template"
                    )}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Sticker Field Visibility &amp; Printer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center justify-between gap-3 text-[15px]">
                <div>
                  <p className="font-medium">Show Store Name on Label</p>
                  <p className="text-sm text-muted-foreground">Optional header on 40×25mm and 50×30mm stickers</p>
                </div>
                <Switch
                  checked={settings.labelShowStoreName}
                  onCheckedChange={(v) => void persistLabelSetting({ labelShowStoreName: v }, "Label setting updated")}
                />
              </div>

              <div className="flex items-center justify-between gap-3 text-[15px]">
                <div>
                  <p className="font-medium">Show Internal SKU Code</p>
                  <p className="text-sm text-muted-foreground">Prints SKU footer below price line</p>
                </div>
                <Switch
                  checked={settings.labelShowSku}
                  onCheckedChange={(v) => void persistLabelSetting({ labelShowSku: v }, "Label setting updated")}
                />
              </div>

              <div className="rounded-md border border-border bg-muted/30 p-3.5 text-[15px] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold">
                    <Printer className="h-4 w-4" />
                    {settings.printerConfig.labelPrinterName}
                  </span>
                  <Badge variant="outline">{settings.printerConfig.labelPrinterConnection}</Badge>
                </div>
                <Button size="sm" variant="outline" isLoading={testing} onClick={handleTestPrinter}>
                  <Wifi className="h-4 w-4" />
                  Test Printer Connection
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sample Label Preview ({LABEL_TEMPLATES[settings.defaultLabelSize].label})</CardTitle>
            </CardHeader>
            <CardContent>
              {sampleProduct && (
                <LabelSheetPreview
                  template={settings.defaultLabelSize}
                  items={[
                    {
                      sellableKey: sampleProduct.id,
                      productId: sampleProduct.id,
                      productName: sampleProduct.name,
                      sku: sampleProduct.sku,
                      barcode: sampleProduct.barcode,
                      barcodeType: sampleProduct.barcodeType,
                      sellingPrice: sampleProduct.sellingPrice,
                      mrp: sampleProduct.mrp,
                      quantity: 2,
                    },
                  ]}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PermissionGuard>
  );
}
