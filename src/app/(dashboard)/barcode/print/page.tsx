"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { History, Plus, Printer, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { BarcodePrintItem, BarcodePrintJob, LabelTemplateSize } from "@/types";
import { LABEL_TEMPLATES } from "@/constants";
import { getSellableItems } from "@/utils/barcode";
import { formatDateTime } from "@/utils/format";
import { printerAdapter } from "@/services/hardware/printerAdapter";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { LabelSheetPreview } from "@/components/barcode/LabelSheetPreview";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

function PrintLabelsContent() {
  const searchParams = useSearchParams();
  const preselectedKey = searchParams.get("key");

  const products = usePosStore((s) => s.products);
  const settings = usePosStore((s) => s.settings);
  const printJobs = usePosStore((s) => s.printJobs);
  const recordBarcodePrintJob = usePosStore((s) => s.recordBarcodePrintJob);

  const sellables = React.useMemo(
    () => getSellableItems(products).filter((s) => s.status === "ACTIVE" && Boolean(s.barcode)),
    [products]
  );

  const [template, setTemplate] = React.useState<LabelTemplateSize>(settings.defaultLabelSize);
  const [selectedKey, setSelectedKey] = React.useState(preselectedKey || sellables[0]?.key || "");
  const [qtyInput, setQtyInput] = React.useState(10);
  const [queue, setQueue] = React.useState<BarcodePrintItem[]>(() => {
    const found = sellables.find((s) => s.key === (preselectedKey || sellables[0]?.key));
    if (!found) return [];
    return [
      {
        sellableKey: found.key,
        productId: found.productId,
        variantId: found.variantId,
        productName: found.variantLabel ? `${found.name} (${found.variantLabel})` : found.name,
        sku: found.sku,
        barcode: found.barcode,
        barcodeType: found.barcodeType,
        sellingPrice: found.sellingPrice,
        mrp: found.mrp,
        quantity: 6,
      },
    ];
  });

  const handleAddToQueue = () => {
    const item = sellables.find((s) => s.key === selectedKey);
    if (!item || qtyInput <= 0) return;
    setQueue((prev) => {
      const exists = prev.find((q) => q.sellableKey === item.key);
      if (exists) {
        return prev.map((q) =>
          q.sellableKey === item.key ? { ...q, quantity: q.quantity + qtyInput } : q
        );
      }
      return [
        ...prev,
        {
          sellableKey: item.key,
          productId: item.productId,
          variantId: item.variantId,
          productName: item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name,
          sku: item.sku,
          barcode: item.barcode,
          barcodeType: item.barcodeType,
          sellingPrice: item.sellingPrice,
          mrp: item.mrp,
          quantity: qtyInput,
        },
      ];
    });
  };

  const handleExecutePrint = async (itemsToPrint: BarcodePrintItem[], isReprint = false) => {
    if (itemsToPrint.length === 0) {
      toast.error("Print queue is empty");
      return;
    }
    const totalLabels = itemsToPrint.reduce((sum, i) => sum + i.quantity, 0);
    if (DATA_MODE === "api") {
      try {
        const createdJob = await apiRegistry.barcodes.recordPrintJob({
          template,
          printerName: settings.printerConfig.labelPrinterName,
          totalLabels,
          items: itemsToPrint,
          isReprint,
        });
        usePosStore.setState((state) => ({
          printJobs: [createdJob, ...state.printJobs],
        }));
        const result = await printerAdapter.printLabels(createdJob, settings);
        if (result.ok) toast.success(result.message);
        else toast.warning(result.message);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to record barcode print job");
      }
      return;
    }
    const jobRes = recordBarcodePrintJob({
      template,
      printerName: settings.printerConfig.labelPrinterName,
      totalLabels,
      items: itemsToPrint,
      isReprint,
    });
    if (!jobRes.ok || !jobRes.data) return;

    const result = await printerAdapter.printLabels(jobRes.data, settings);
    if (result.ok) toast.success(result.message);
    else toast.warning(result.message);
  };

  const handleReprintJob = async (job: BarcodePrintJob) => {
    // SRS Rule: Reprinting retains exact existing barcode values without generating new barcodes
    setQueue(job.items);
    setTemplate(job.template);
    await handleExecutePrint(job.items, true);
  };

  const totalLabels = queue.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Barcode Label Printing & Reprint Queue"
        description="Preview and print barcode stickers on thermal or sheet label printers. Reprinting retains existing barcode values."
        breadcrumbs={[
          { label: "Barcode Management", href: "/barcode" },
          { label: "Print Labels" },
        ]}
        actions={
          <Button
            onClick={() => handleExecutePrint(queue, false)}
            disabled={totalLabels === 0}
            className="no-print"
          >
            <Printer className="h-4 w-4" />
            Print {totalLabels} Label(s)
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-1 no-print">
          <Card>
            <CardHeader>
              <CardTitle>Print Configuration</CardTitle>
              <CardDescription>
                Printer: {settings.printerConfig.labelPrinterName}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Label Template</Label>
                <Select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value as LabelTemplateSize)}
                >
                  {Object.values(LABEL_TEMPLATES).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Select Product</Label>
                <Select value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)}>
                  {sellables.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.name} {s.variantLabel ? `(${s.variantLabel})` : ""} [{s.barcode}]
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex items-end gap-2">
                <div className="space-y-1.5 flex-1">
                  <Label>Label Quantity</Label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={qtyInput}
                    onChange={(e) => setQtyInput(Math.max(1, Number(e.target.value)))}
                  />
                </div>
                <Button type="button" variant="outline" onClick={handleAddToQueue}>
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>

              <div className="space-y-2.5 border-t border-border pt-3.5">
                <p className="text-[15px] font-semibold">Print Queue ({queue.length} items)</p>
                {queue.map((q) => (
                  <div
                    key={q.sellableKey}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-[15px]"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-medium">{q.productName}</p>
                      <p className="font-mono text-sm text-muted-foreground">
                        {q.barcode} × {q.quantity}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setQueue((prev) => prev.filter((item) => item.sellableKey !== q.sellableKey))
                      }
                      className="text-destructive hover:opacity-80"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5 text-primary" />
                Recent Print History (Reprint)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 max-h-72 overflow-y-auto">
              {printJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between rounded-md border border-border p-3 text-[15px]"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{job.totalLabels} labels</span>
                      <Badge variant="outline">{job.template}</Badge>
                      {job.isReprint && <Badge variant="secondary">Reprint</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {job.printedBy} · {formatDateTime(job.printedAt)}
                    </p>
                  </div>
                  <Button size="xs" variant="outline" onClick={() => handleReprintJob(job)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reprint
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:col-span-2">
          <CardHeader className="no-print">
            <CardTitle>Print Sheet Preview</CardTitle>
            <CardDescription>
              Ready for thermal label roll or A4 sticker sheet printing
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LabelSheetPreview items={queue} template={template} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function PrintLabelsPage() {
  return (
    <PermissionGuard permission="barcode.print">
      <React.Suspense fallback={<div className="p-6 text-base text-muted-foreground">Loading print queue...</div>}>
        <PrintLabelsContent />
      </React.Suspense>
    </PermissionGuard>
  );
}
