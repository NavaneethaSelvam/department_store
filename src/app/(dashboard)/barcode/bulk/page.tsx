"use client";

import * as React from "react";
import { Printer, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { BarcodePrintItem, LabelTemplateSize } from "@/types";
import { LABEL_TEMPLATES } from "@/constants";
import { getSellableItems } from "@/utils/barcode";
import { printerAdapter } from "@/services/hardware/printerAdapter";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { LabelSheetPreview } from "@/components/barcode/LabelSheetPreview";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function BulkBarcodePage() {
  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const bulkGenerateMissingBarcodes = usePosStore((s) => s.bulkGenerateMissingBarcodes);
  const recordBarcodePrintJob = usePosStore((s) => s.recordBarcodePrintJob);

  const sellables = React.useMemo(
    () => getSellableItems(products).filter((s) => s.status === "ACTIVE"),
    [products]
  );

  const [selectedQty, setSelectedQty] = React.useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    if (sellables[0]) init[sellables[0].key] = 4;
    return init;
  });
  const [template, setTemplate] = React.useState<LabelTemplateSize>(settings.defaultLabelSize);

  const printItems: BarcodePrintItem[] = React.useMemo(() => {
    return sellables
      .filter((s) => (selectedQty[s.key] || 0) > 0 && Boolean(s.barcode))
      .map((s) => ({
        sellableKey: s.key,
        productId: s.productId,
        variantId: s.variantId,
        productName: s.variantLabel ? `${s.name} (${s.variantLabel})` : s.name,
        sku: s.sku,
        barcode: s.barcode,
        barcodeType: s.barcodeType,
        sellingPrice: s.sellingPrice,
        mrp: s.mrp,
        quantity: selectedQty[s.key] || 0,
      }));
  }, [sellables, selectedQty]);

  const totalLabels = printItems.reduce((sum, i) => sum + i.quantity, 0);

  const handleBulkGenerateMissing = async () => {
    const keys = sellables.filter((s) => !s.barcode).map((s) => s.key);
    if (keys.length === 0) {
      toast.info("All active sellable items already have assigned barcodes.");
      return;
    }
    if (DATA_MODE === "api") {
      try {
        const res = await apiRegistry.barcodes.bulkGenerate(keys);
        window.dispatchEvent(new Event("pos:refresh-app-data"));
        toast.success(`Generated Code 128 barcodes for ${res.updatedCount} item(s).`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to bulk generate barcodes");
      }
      return;
    }
    const res = bulkGenerateMissingBarcodes(keys);
    if (res.ok) toast.success(`Generated Code 128 barcodes for ${res.data} item(s).`);
  };

  const handlePrintAll = async () => {
    if (printItems.length === 0) {
      toast.error("Enter label quantity > 0 for at least one product");
      return;
    }
    if (DATA_MODE === "api") {
      try {
        const createdJob = await apiRegistry.barcodes.recordPrintJob({
          template,
          printerName: settings.printerConfig.labelPrinterName,
          totalLabels,
          items: printItems,
          isReprint: false,
        });
        usePosStore.setState((state) => ({
          printJobs: [createdJob, ...state.printJobs],
        }));
        const printRes = await printerAdapter.printLabels(createdJob, settings);
        if (printRes.ok) toast.success(printRes.message);
        else toast.warning(printRes.message);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to record barcode print job");
      }
      return;
    }
    const jobRes = recordBarcodePrintJob({
      template,
      printerName: settings.printerConfig.labelPrinterName,
      totalLabels,
      items: printItems,
      isReprint: false,
    });
    if (!jobRes.ok || !jobRes.data) return;

    const printRes = await printerAdapter.printLabels(jobRes.data, settings);
    if (printRes.ok) toast.success(printRes.message);
    else toast.warning(printRes.message);
  };

  return (
    <PermissionGuard permission="barcode.generate">
      <div className="space-y-5">
        <PageHeader
          title="Bulk Barcode Generation & Label Batch"
          description="Select multiple products, configure sticker counts per item, preview labels, and print in bulk."
          breadcrumbs={[
            { label: "Barcode Management", href: "/barcode" },
            { label: "Bulk Generation" },
          ]}
          actions={
            <div className="flex flex-wrap gap-2 no-print">
              <Button variant="outline" size="sm" onClick={handleBulkGenerateMissing}>
                <Sparkles className="h-3.5 w-3.5" />
                Generate Missing Barcodes
              </Button>
              <Button size="sm" onClick={handlePrintAll} disabled={totalLabels === 0}>
                <Printer className="h-3.5 w-3.5" />
                Print {totalLabels} Labels
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card className="no-print">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>1. Select Products &amp; Label Quantities</CardTitle>
                <CardDescription>
                  Tip: Click &quot;Match Stock&quot; to set sticker count equal to current stock.
                </CardDescription>
              </div>
              <Select
                value={template}
                onChange={(e) => setTemplate(e.target.value as LabelTemplateSize)}
                className="w-56"
              >
                {Object.values(LABEL_TEMPLATES).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </CardHeader>
            <CardContent className="max-h-[480px] overflow-y-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product / Barcode</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead className="w-40">Label Qty</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sellables.map((s) => (
                    <TableRow key={s.key}>
                      <TableCell>
                        <p className="font-semibold">
                          {s.name} {s.variantLabel ? `(${s.variantLabel})` : ""}
                        </p>
                        <p className="font-mono text-sm text-muted-foreground">
                          {s.barcode || "No barcode"} · {s.sku}
                        </p>
                      </TableCell>
                      <TableCell className="tabular-nums font-medium">{s.currentStock}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            min={0}
                            max={500}
                            className="h-9 w-20"
                            value={selectedQty[s.key] ?? 0}
                            onChange={(e) =>
                              setSelectedQty((prev) => ({
                                ...prev,
                                [s.key]: Math.max(0, Number(e.target.value)),
                              }))
                            }
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              setSelectedQty((prev) => ({
                                ...prev,
                                [s.key]: s.currentStock,
                              }))
                            }
                            title="Match current stock"
                          >
                            Stock
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="no-print">
              <CardTitle>2. Live Print Preview</CardTitle>
              <CardDescription>
                Exact layout for {LABEL_TEMPLATES[template].label}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LabelSheetPreview items={printItems} template={template} />
            </CardContent>
          </Card>
        </div>
      </div>
    </PermissionGuard>
  );
}
