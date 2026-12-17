"use client";

import * as React from "react";
import Image from "next/image";
import { Download, Printer, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { SaleInvoice } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { usePosStore } from "@/store/usePosStore";
import { formatCurrency, formatDateTime } from "@/utils/format";
import { downloadInvoicePdf } from "@/utils/export";
import { getInvoiceAfterReturns } from "@/utils/invoice";
import { getSellableItems } from "@/utils/barcode";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { printerAdapter } from "@/services/hardware/printerAdapter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface InvoiceViewerProps {
  invoice: SaleInvoice;
  isDuplicate?: boolean;
  onReprintLogged?: () => void;
}

export function InvoiceViewer({
  invoice,
  isDuplicate = false,
  onReprintLogged,
}: InvoiceViewerProps) {
  const settings = usePosStore((s) => s.settings);
  const products = usePosStore((s) => s.products);
  const incrementInvoiceReprint = usePosStore((s) => s.incrementInvoiceReprint);
  const [layout, setLayout] = React.useState<"A4" | "THERMAL">("A4");
  const [localReprintCount, setLocalReprintCount] = React.useState(invoice.reprintCount);
  const cur = settings.currencySymbol;
  const paymentStatus = invoice.creditAmount > 0 ? "Due" : "Paid";
  const snapshotStoreName = invoice.storeSnapshot?.storeName ?? settings.storeName;
  const snapshotStoreAddress = invoice.storeSnapshot?.storeAddress ?? settings.storeAddress;
  const snapshotGstin = invoice.storeSnapshot?.gstin ?? settings.gstin;
  const storeLogoUrl = settings.storeLogoUrl;
  const sellableLabels = React.useMemo(
    () => new Map(getSellableItems(products).map((item) => [item.key, item.variantLabel])),
    [products],
  );
  const invoiceWithLabels = React.useMemo(
    () =>
      invoice.items.map((item) => {
        const key = item.variantId
          ? `${item.productId}__${item.variantId}`
          : item.productId;
        if (item.variantLabel?.trim()) return item;
        return { ...item, variantLabel: sellableLabels.get(key) };
      }),
    [invoice.items, sellableLabels],
  );
  const displayInvoice = React.useMemo(
    () => getInvoiceAfterReturns({ ...invoice, items: invoiceWithLabels }),
    [invoice, invoiceWithLabels],
  );
  const invoiceItems = displayInvoice.items;
  const snapshotFooter =
    invoice.storeSnapshot?.invoiceFooter ||
    settings.invoiceFooter ||
    `Thank you for shopping with ${snapshotStoreName}! Goods once sold can be returned with original invoice per store policy.`;

  React.useEffect(() => {
    setLocalReprintCount(invoice.reprintCount);
  }, [invoice.id, invoice.reprintCount]);

  const handlePrint = async (duplicateCopy: boolean) => {
    if (duplicateCopy) {
      if (DATA_MODE === "api") {
        try {
          const res = await apiRegistry.sales.print(invoice.id, {
            format: layout === "THERMAL" ? "thermal" : "a4",
            reprint: true,
          });
          setLocalReprintCount(res.invoice.reprintCount);
          onReprintLogged?.();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Unable to log duplicate reprint");
          return;
        }
      } else {
        incrementInvoiceReprint(invoice.id);
        onReprintLogged?.();
      }
    }
    const res = await printerAdapter.printReceipt(displayInvoice, settings);
    if (res.ok) toast.success(res.message);
    else toast.warning(res.message);
  };

  const handleDownloadPdf = async () => {
    const dup = isDuplicate || localReprintCount > 0;
    if (DATA_MODE === "api") {
      try {
        await apiRegistry.sales.downloadPdf(
          invoice.id,
          `${invoice.invoiceNumber}${dup ? "-DUPLICATE" : ""}.pdf`,
          false,
        );
        toast.success("Downloaded server-generated GST Invoice PDF");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to download GST Invoice PDF");
      }
      return;
    }
    downloadInvoicePdf(displayInvoice, settings, dup);
    toast.success("Downloaded GST Invoice PDF");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 no-print">
        <div className="flex items-center gap-1.5">
          <Button
            size="xs"
            variant={layout === "A4" ? "primary" : "outline"}
            onClick={() => setLayout("A4")}
          >
            A4 Tax Invoice
          </Button>
          <Button
            size="xs"
            variant={layout === "THERMAL" ? "primary" : "outline"}
            onClick={() => setLayout("THERMAL")}
          >
            <ReceiptText className="h-3.5 w-3.5" />
            Thermal ({settings.printerConfig.receiptWidth})
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              void handleDownloadPdf();
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </Button>
          <Button size="xs" variant="outline" onClick={() => handlePrint(true)}>
            <Printer className="h-3.5 w-3.5" />
            Reprint Duplicate
          </Button>
          <Button size="xs" onClick={() => handlePrint(false)}>
            <Printer className="h-3.5 w-3.5" />
            Print Invoice
          </Button>
        </div>
      </div>

      {layout === "A4" ? (
        <div
          className="invoice-print-root mx-auto max-w-3xl rounded-lg border border-slate-300 bg-white p-6 text-slate-900 shadow-sm print:border-none print:shadow-none"
          data-print-layout="A4"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
            <div className="flex min-w-0 items-start gap-3">
              {storeLogoUrl && (
                <Image
                  src={storeLogoUrl}
                  alt={`${snapshotStoreName} logo`}
                  width={72}
                  height={72}
                  unoptimized
                  className="h-16 w-16 shrink-0 object-contain"
                />
              )}
              <div>
                <h2 className="text-xl font-bold">{snapshotStoreName}</h2>
                <p className="max-w-sm text-sm text-slate-600">{snapshotStoreAddress}</p>
                <p className="mt-1 text-sm text-slate-700">
                  Phone: {settings.storePhone} · GSTIN: <strong>{snapshotGstin}</strong>
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold uppercase tracking-wide text-blue-900">
                Tax Invoice
              </p>
              {(isDuplicate || localReprintCount > 0) && (
                <Badge variant="warning" className="mt-1">
                  DUPLICATE COPY (Reprints: {localReprintCount})
                </Badge>
              )}
              {invoice.status === "CANCELLED" && (
                <Badge variant="danger" className="mt-1 ml-1">
                  CANCELLED
                </Badge>
              )}
              {invoice.status === "PARTIALLY_RETURNED" && (
                <Badge variant="warning" className="mt-1 ml-1">
                  PARTIALLY RETURNED
                </Badge>
              )}
              {invoice.status === "RETURNED" && (
                <Badge variant="warning" className="mt-1 ml-1">
                  RETURNED
                </Badge>
              )}
              <p className="mt-1 font-mono text-sm font-semibold">{invoice.invoiceNumber}</p>
              <p className="text-sm text-slate-600">{formatDateTime(invoice.createdAt)}</p>
              <p className="text-sm font-semibold">Payment Status: {paymentStatus}</p>
            </div>
          </div>

          <div className="my-4 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="font-semibold text-slate-500">Billed To:</p>
              <p className="font-semibold">{invoice.customerName}</p>
              {invoice.customerMobile && <p>Mobile: {invoice.customerMobile}</p>}
              {invoice.customerGstin && <p>Customer GSTIN: {invoice.customerGstin}</p>}
            </div>
            <div className="text-right">
              <p className="font-semibold text-slate-500">Cashier &amp; Supply:</p>
              <p>Cashier: {invoice.cashierName}</p>
              <p>
                {invoice.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}
              </p>
            </div>
          </div>

          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-100 text-left">
                <th className="py-2.5 px-2">#</th>
                <th className="py-2.5 px-2">Item &amp; HSN</th>
                <th className="py-2.5 px-2 text-right">Qty</th>
                <th className="py-2.5 px-2 text-right">Rate</th>
                <th className="py-2.5 px-2 text-right">Disc</th>
                <th className="py-2.5 px-2 text-right">Taxable</th>
                <th className="py-2.5 px-2 text-right">GST</th>
                <th className="py-2.5 px-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoiceItems.map((item, idx) => (
                <tr key={item.sellableKey}>
                  <td className="py-2.5 px-2">{idx + 1}</td>
                  <td className="py-2.5 px-2">
                    <p className="font-medium">
                      {item.name} {item.variantLabel ? `- ${item.variantLabel}` : ""}
                    </p>
                    <p className="text-xs text-slate-500">
                      SKU: {item.sku} · HSN: {item.hsnCode}
                    </p>
                    {item.returnedQty > 0 && (
                      <p className="text-xs font-semibold text-amber-700">
                        Returned: {item.returnedQty}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrency(item.unitPrice, cur)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrency(item.itemDiscountAmount, cur)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {formatCurrency(item.taxableAmount, cur)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {item.gstRate}% (
                    {formatCurrency(
                      invoice.isInterState ? item.igstAmount : item.cgstAmount + item.sgstAmount,
                      cur
                    )}
                    )
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold tabular-nums">
                    {formatCurrency(item.lineTotal, cur)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex flex-col justify-between gap-4 border-t border-slate-300 pt-3 sm:flex-row">
            <div className="text-sm space-y-1">
              <p>
                Payment Mode:{" "}
                <strong>{PAYMENT_METHOD_LABELS[invoice.paymentMethod]}</strong>
                {invoice.paymentReference ? ` (Ref: ${invoice.paymentReference})` : ""}
              </p>
              {invoice.splitPayments && invoice.splitPayments.length > 0 && (
                <div className="text-xs text-slate-600">
                  {invoice.splitPayments.map((sp, i) => (
                    <span key={i} className="mr-3">
                      {PAYMENT_METHOD_LABELS[sp.method]}: {formatCurrency(sp.amount, cur)}
                    </span>
                  ))}
                </div>
              )}
              {invoice.amountTendered !== undefined && (
                <p className="text-xs text-slate-600">
                  Tendered: {formatCurrency(invoice.amountTendered, cur)} · Change:{" "}
                  {formatCurrency(invoice.changeGiven || 0, cur)}
                </p>
              )}
            </div>

            <div className="w-full max-w-xs space-y-1.5 text-sm tabular-nums">
              <div className="flex justify-between">
                <span>Taxable Amount</span>
                <span>{formatCurrency(displayInvoice.taxableTotal, cur)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Total Discount</span>
                <span>-{formatCurrency(displayInvoice.totalDiscount, cur)}</span>
              </div>
              {invoice.isInterState ? (
                <div className="flex justify-between">
                  <span>IGST</span>
                  <span>{formatCurrency(displayInvoice.igstTotal, cur)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span>CGST</span>
                    <span>{formatCurrency(displayInvoice.cgstTotal, cur)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST</span>
                    <span>{formatCurrency(displayInvoice.sgstTotal, cur)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span>Gross Subtotal</span>
                <span>{formatCurrency(displayInvoice.grossSubtotal, cur)}</span>
              </div>
              {displayInvoice.roundOff !== 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Round Off</span>
                  <span>{formatCurrency(displayInvoice.roundOff, cur)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold">
                <span>Grand Total</span>
                <span>{formatCurrency(displayInvoice.grandTotal, cur)}</span>
              </div>
            </div>
          </div>

          <p className="mt-5 border-t border-dashed border-slate-300 pt-3 text-center text-sm text-slate-500">
            {snapshotFooter}
          </p>
        </div>
      ) : (
        /* Thermal 58mm / 80mm Receipt Layout */
        <div
          className={`invoice-print-root mx-auto rounded border border-slate-300 bg-white p-3 font-mono text-[11px] text-slate-900 shadow-sm print:border-none print:shadow-none ${
            settings.printerConfig.receiptWidth === "58mm" ? "w-[220px]" : "w-[300px]"
          }`}
          data-print-layout="THERMAL"
          data-receipt-width={settings.printerConfig.receiptWidth}
        >
          <div className="border-b border-dashed border-slate-400 pb-2 text-center">
            {storeLogoUrl && (
              <Image
                src={storeLogoUrl}
                alt={`${snapshotStoreName} logo`}
                width={64}
                height={64}
                unoptimized
                className="mx-auto mb-1 h-12 w-12 object-contain"
              />
            )}
            <p className="text-xs font-bold uppercase">{snapshotStoreName}</p>
            <p className="text-[10px] leading-tight">{snapshotStoreAddress}</p>
            <p className="text-[10px]">Ph: {settings.storePhone}</p>
            <p className="text-[10px]">GSTIN: {snapshotGstin}</p>
            {(isDuplicate || localReprintCount > 0) && (
              <p className="mt-1 font-bold">*** DUPLICATE COPY ***</p>
            )}
          </div>

          <div className="border-b border-dashed border-slate-400 py-1.5 text-[10px]">
            <p>Inv: {invoice.invoiceNumber}</p>
            <p>Date: {formatDateTime(invoice.createdAt)}</p>
            <p>Cust: {invoice.customerName}</p>
            {invoice.customerMobile && <p>Mobile: {invoice.customerMobile}</p>}
            {invoice.customerGstin && <p>GSTIN: {invoice.customerGstin}</p>}
            <p>Cashier: {invoice.cashierName}</p>
          </div>

          <div className="border-b border-dashed border-slate-400 py-1.5 space-y-1">
            <div className="flex justify-between font-bold">
              <span>ITEM</span>
              <span>QTY x RATE = AMT</span>
            </div>
            {invoiceItems.map((item) => (
              <div key={item.sellableKey} className="break-words">
                <p className="font-medium">
                  {item.name} {item.variantLabel ? `- ${item.variantLabel}` : ""}
                </p>
                {item.returnedQty > 0 && <p className="font-semibold">Returned: {item.returnedQty}</p>}
                <div className="flex justify-between text-[10px]">
                  <span>GST {item.gstRate}%</span>
                  <span>
                    {item.quantity} x {item.unitPrice.toFixed(2)} = {item.lineTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-0.5 py-1.5 text-[10px]">
            <div className="flex justify-between">
              <span>Taxable Amount:</span>
              <span>{displayInvoice.taxableTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Discount:</span>
              <span>-{displayInvoice.totalDiscount.toFixed(2)}</span>
            </div>
            {invoice.isInterState ? (
              <div className="flex justify-between">
                <span>IGST:</span>
                <span>{displayInvoice.igstTotal.toFixed(2)}</span>
              </div>
            ) : (
              <div className="flex justify-between">
                <span>CGST+SGST:</span>
                <span>{(displayInvoice.cgstTotal + displayInvoice.sgstTotal).toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Gross Subtotal:</span>
              <span>{displayInvoice.grossSubtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-dashed border-slate-400 pt-1 text-xs font-bold">
              <span>NET TOTAL:</span>
              <span>
                {cur}
                {displayInvoice.grandTotal.toFixed(2)}
              </span>
            </div>
            <p className="pt-1">Paid via: {PAYMENT_METHOD_LABELS[invoice.paymentMethod]}</p>
            {invoice.splitPayments && invoice.splitPayments.length > 0 && (
              <div>
                {invoice.splitPayments.map((sp, i) => (
                  <p key={i}>
                    {PAYMENT_METHOD_LABELS[sp.method]}: {formatCurrency(sp.amount, cur)}
                  </p>
                ))}
              </div>
            )}
            {invoice.paymentReference && <p>Payment Ref: {invoice.paymentReference}</p>}
            <p>Payment Status: {paymentStatus}</p>
          </div>

          <p className="border-t border-dashed border-slate-400 pt-2 text-center text-[10px]">
            Thank You! Visit Again.
          </p>
        </div>
      )}
    </div>
  );
}
