"use client";

import * as React from "react";
import { BarcodePrintItem, LabelTemplateSize } from "@/types";
import { LABEL_TEMPLATES } from "@/constants";
import { usePosStore } from "@/store/usePosStore";
import { formatCurrency } from "@/utils/format";
import { BarcodeRenderer } from "@/components/shared/BarcodeRenderer";

interface LabelSheetPreviewProps {
  items: BarcodePrintItem[];
  template: LabelTemplateSize;
  showStoreName?: boolean;
  showSku?: boolean;
  maxPreviewLabels?: number;
}

export function LabelSheetPreview({
  items,
  template,
  showStoreName,
  showSku,
  maxPreviewLabels = 60,
}: LabelSheetPreviewProps) {
  const settings = usePosStore((s) => s.settings);
  const tmpl = LABEL_TEMPLATES[template];
  const cur = settings.currencySymbol;
  const includeStore = showStoreName ?? settings.labelShowStoreName;
  const includeSku = showSku ?? settings.labelShowSku;

  const expanded = React.useMemo(() => {
    const list: (BarcodePrintItem & { copyIdx: number })[] = [];
    for (const item of items) {
      const qty = Math.max(0, Math.min(item.quantity, 500));
      for (let i = 0; i < qty; i++) {
        list.push({ ...item, copyIdx: i });
      }
    }
    return list;
  }, [items]);

  const previewList = expanded.slice(0, maxPreviewLabels);
  const isCompact = template === "25x15";

  if (expanded.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        Select at least one product with quantity &gt; 0 to preview barcode labels.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-muted-foreground no-print">
        <span>
          Template: <strong>{tmpl.label}</strong> · Total Labels: <strong>{expanded.length}</strong>
        </span>
        {expanded.length > maxPreviewLabels && (
          <span>Showing first {maxPreviewLabels} labels in screen preview (all {expanded.length} print)</span>
        )}
      </div>

      <div className="rounded-lg border border-border bg-slate-100 p-4 dark:bg-slate-900 print:border-none print:bg-white print:p-0">
        <div className="flex flex-wrap gap-2 print:gap-1">
          {previewList.map((label, idx) => (
            <div
              key={`${label.sellableKey}-${idx}`}
              style={{
                width: `${tmpl.widthMm * 3.2}px`,
                minHeight: `${tmpl.heightMm * 3.2}px`,
              }}
              className="flex flex-col justify-between overflow-hidden rounded border border-slate-300 bg-white p-1.5 text-slate-900 shadow-sm print:shadow-none print:border-slate-400"
            >
              {includeStore && !isCompact && (
                <p className="truncate text-center text-[8px] font-bold uppercase tracking-wider text-slate-600">
                  {settings.storeName}
                </p>
              )}
              <p
                className={`truncate text-center font-semibold leading-tight ${
                  isCompact ? "text-[8px]" : "text-[10px]"
                }`}
              >
                {label.productName}
              </p>

              <div className="flex justify-center overflow-hidden">
                <BarcodeRenderer
                  value={label.barcode}
                  format={label.barcodeType}
                  height={isCompact ? 18 : template === "40x25" ? 26 : 32}
                  width={isCompact ? 1.0 : 1.3}
                  fontSize={isCompact ? 7 : 9}
                />
              </div>

              <div
                className={`flex items-center justify-between border-t border-slate-200 pt-0.5 font-bold tabular-nums ${
                  isCompact ? "text-[7px]" : "text-[9px]"
                }`}
              >
                <span>Price: {formatCurrency(label.sellingPrice, cur)}</span>
                {!isCompact && (
                  <span className="text-slate-500">MRP: {formatCurrency(label.mrp, cur)}</span>
                )}
              </div>
              {includeSku && !isCompact && (
                <p className="truncate text-center font-mono text-[7px] text-slate-500">
                  SKU: {label.sku}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
