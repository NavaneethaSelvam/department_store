import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { SaleInvoice, StoreSettings } from "@/types";
import { PAYMENT_METHOD_LABELS } from "@/constants";
import { formatCurrency, formatDateTime } from "./format";

export function exportToExcel<T extends Record<string, unknown>>(
  rows: T[],
  fileName: string,
  sheetName = "Sheet1"
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
}

export async function parseExcelFile(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet]);
}

export function exportTableToPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  fileName: string,
  store?: StoreSettings
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? "landscape" : "portrait" });

  doc.setFontSize(14);
  doc.text(store?.storeName || "Departmental Store", 14, 15);
  doc.setFontSize(9);
  if (store?.gstin) {
    doc.text(`GSTIN: ${store.gstin} | ${store.storeAddress}`, 14, 21);
  }
  doc.setFontSize(12);
  doc.text(title, 14, 30);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(subtitle, 14, 36);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 42,
    head: [headers],
    body: rows,
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
  });

  doc.save(`${fileName}.pdf`);
}

export function downloadInvoicePdf(
  invoice: SaleInvoice,
  store: StoreSettings,
  isDuplicate = false
): void {
  const doc = new jsPDF();
  const cur = "Rs.";
  const headerTextX = store.storeLogoUrl?.startsWith("data:image/jpeg;base64,") ? 42 : 14;

  doc.setFontSize(16);
  if (headerTextX !== 14 && store.storeLogoUrl) {
    doc.addImage(store.storeLogoUrl, "JPEG", 14, 8, 24, 24);
  }
  doc.text(store.storeName, headerTextX, 16);
  doc.setFontSize(9);
  doc.text(store.storeAddress, headerTextX, 22);
  doc.text(`Phone: ${store.storePhone} | GSTIN: ${store.gstin}`, headerTextX, 27);

  doc.setFontSize(13);
  doc.text(isDuplicate ? "TAX INVOICE (DUPLICATE COPY)" : "TAX INVOICE", 196, 16, {
    align: "right",
  });
  doc.setFontSize(9);
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, 196, 22, { align: "right" });
  doc.text(`Date: ${formatDateTime(invoice.createdAt)}`, 196, 27, { align: "right" });
  doc.text(`Cashier: ${invoice.cashierName}`, 196, 32, { align: "right" });

  doc.line(14, 36, 196, 36);
  doc.text(`Customer: ${invoice.customerName}`, 14, 42);
  if (invoice.customerMobile) {
    doc.text(`Mobile: ${invoice.customerMobile}`, 14, 47);
  }
  if (invoice.customerGstin) {
    doc.text(`Customer GSTIN: ${invoice.customerGstin}`, 196, 42, { align: "right" });
  }
  doc.text(
    `Supply Type: ${invoice.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}`,
    196,
    47,
    { align: "right" }
  );

  autoTable(doc, {
    startY: 53,
    head: [
      [
        "#",
        "Item",
        "HSN",
        "Qty",
        "Rate",
        "Disc",
        "Taxable",
        "GST%",
        invoice.isInterState ? "IGST" : "CGST+SGST",
        "Total",
      ],
    ],
    body: invoice.items.map((item, i) => [
      i + 1,
      `${item.variantLabel ? `${item.name} - ${item.variantLabel}` : item.name}${
        item.returnedQty > 0 ? ` (Returned: ${item.returnedQty})` : ""
      }`,
      item.hsnCode,
      item.quantity,
      formatCurrency(item.unitPrice, cur),
      formatCurrency(item.itemDiscountAmount, cur),
      formatCurrency(item.taxableAmount, cur),
      `${item.gstRate}%`,
      invoice.isInterState
        ? formatCurrency(item.igstAmount, cur)
        : formatCurrency(item.cgstAmount + item.sgstAmount, cur),
      formatCurrency(item.lineTotal, cur),
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 58, 138] },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  doc.setFontSize(9);
  doc.text(`Taxable Amount: ${formatCurrency(invoice.taxableTotal, cur)}`, 196, finalY, {
    align: "right",
  });
  doc.text(`Total Discount: -${formatCurrency(invoice.totalDiscount, cur)}`, 196, finalY + 5, {
    align: "right",
  });
  if (invoice.isInterState) {
    doc.text(`IGST: ${formatCurrency(invoice.igstTotal, cur)}`, 196, finalY + 10, {
      align: "right",
    });
  } else {
    doc.text(
      `CGST: ${formatCurrency(invoice.cgstTotal, cur)} | SGST: ${formatCurrency(
        invoice.sgstTotal,
        cur
      )}`,
      196,
      finalY + 10,
      { align: "right" }
    );
  }
  doc.setFontSize(9);
  doc.text(`Gross Subtotal: ${formatCurrency(invoice.grossSubtotal, cur)}`, 196, finalY + 15, {
    align: "right",
  });
  doc.setFontSize(12);
  doc.text(`Grand Total: ${formatCurrency(invoice.grandTotal, cur)}`, 196, finalY + 23, {
    align: "right",
  });
  doc.setFontSize(9);
  doc.text(
    `Payment Method: ${PAYMENT_METHOD_LABELS[invoice.paymentMethod]}${
      invoice.paymentReference ? ` (${invoice.paymentReference})` : ""
    }`,
    14,
    finalY + 23
  );

  doc.save(`${invoice.invoiceNumber}${isDuplicate ? "-DUPLICATE" : ""}.pdf`);
}
