"use client";

import * as React from "react";
import JsBarcode from "jsbarcode";
import { BarcodeStandard } from "@/types";

interface BarcodeRendererProps {
  value: string;
  format?: BarcodeStandard;
  height?: number;
  width?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

export function BarcodeRenderer({
  value,
  format = "CODE128",
  height = 42,
  width = 1.6,
  fontSize = 11,
  displayValue = true,
  className,
}: BarcodeRendererProps) {
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      setError(null);
      const jsBarcodeFormat =
        format === "EAN13" ? "EAN13" : format === "EAN8" ? "EAN8" : "CODE128";
      JsBarcode(svgRef.current, value, {
        format: jsBarcodeFormat,
        width,
        height,
        displayValue,
        fontSize,
        margin: 2,
        background: "#ffffff",
        lineColor: "#0f172a",
      });
    } catch {
      setError(`Invalid ${format} barcode: ${value}`);
    }
  }, [value, format, height, width, fontSize, displayValue]);

  if (!value) {
    return <span className="text-sm text-muted-foreground">No barcode</span>;
  }

  if (error) {
    return (
      <div className="rounded border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-sm text-destructive">
        {error}
      </div>
    );
  }

  return <svg ref={svgRef} className={className} />;
}
