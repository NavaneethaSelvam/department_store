/**
 * Minimal dependency-free valid PDF 1.4 invoice generator for server-side GST tax invoice PDF downloads.
 */

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export interface PdfInvoiceData {
  invoiceNumber: string;
  createdAt: string;
  status: string;
  isDuplicate: boolean;
  reprintCount: number;
  storeName: string;
  storeAddress: string;
  storeGstin: string;
  storeState: string;
  storeStateCode: string;
  invoiceFooter: string;
  customerName: string;
  customerMobile?: string;
  customerGstin?: string;
  cashierName: string;
  isInterState: boolean;
  items: Array<{
    name: string;
    sku: string;
    hsnCode: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    itemDiscountAmount: number;
    taxableAmount: number;
    gstRate: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    lineTotal: number;
  }>;
  grossSubtotal: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: string;
}

export function buildGstInvoicePdfBuffer(inv: PdfInvoiceData): Buffer {
  const lines: Array<{ text: string; size: number; bold?: boolean; y: number; x?: number }> = [];
  let y = 800;
  const push = (text: string, size = 9, bold = false, x = 40, step = 14) => {
    lines.push({ text, size, bold, y, x });
    y -= step;
  };

  push(inv.storeName.toUpperCase(), 14, true, 40, 16);
  push(inv.storeAddress.slice(0, 85), 9, false, 40, 12);
  push(`GSTIN: ${inv.storeGstin} | State: ${inv.storeState} (${inv.storeStateCode})`, 9, false, 40, 18);

  const headerTitle = inv.isDuplicate
    ? `TAX INVOICE (DUPLICATE COPY #${inv.reprintCount})`
    : 'TAX INVOICE';
  push(headerTitle, 12, true, 40, 14);
  push(
    `Invoice No: ${inv.invoiceNumber}   |   Date: ${inv.createdAt.slice(0, 19).replace('T', ' ')}   |   Status: ${inv.status}`,
    9,
    false,
    40,
    13,
  );
  push(
    `Customer: ${inv.customerName}${inv.customerMobile ? ` (${inv.customerMobile})` : ''}${inv.customerGstin ? ` | GSTIN: ${inv.customerGstin}` : ''}`,
    9,
    false,
    40,
    13,
  );
  push(
    `Cashier: ${inv.cashierName} | Supply: ${inv.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}`,
    9,
    false,
    40,
    16,
  );
  push('---------------------------------------------------------------------------------------------', 8, false, 40, 12);
  push('#  Item (HSN)                       Qty        Rate     Taxable   GST%       Tax       Total', 8, true, 40, 12);
  push('---------------------------------------------------------------------------------------------', 8, false, 40, 12);

  inv.items.slice(0, 32).forEach((item, idx) => {
    const label = `${item.name} (${item.hsnCode})`.slice(0, 30).padEnd(30, ' ');
    const qty = `${item.quantity} ${item.unit}`.slice(0, 9).padStart(9, ' ');
    const rate = item.unitPrice.toFixed(2).padStart(8, ' ');
    const taxable = item.taxableAmount.toFixed(2).padStart(10, ' ');
    const gstPct = `${item.gstRate}%`.padStart(5, ' ');
    const taxAmt = (inv.isInterState ? item.igstAmount : item.cgstAmount + item.sgstAmount)
      .toFixed(2)
      .padStart(9, ' ');
    const total = item.lineTotal.toFixed(2).padStart(10, ' ');
    push(
      `${String(idx + 1).padEnd(2, ' ')} ${label} ${qty} ${rate} ${taxable} ${gstPct} ${taxAmt} ${total}`,
      8,
      false,
      40,
      12,
    );
  });

  push('---------------------------------------------------------------------------------------------', 8, false, 40, 14);
  push(`Gross Subtotal: Rs. ${inv.grossSubtotal.toFixed(2)}   |   Total Discount: Rs. ${inv.totalDiscount.toFixed(2)}`, 9, false, 40, 13);
  push(`Taxable Value:  Rs. ${inv.taxableTotal.toFixed(2)}`, 9, false, 40, 13);
  if (inv.isInterState) {
    push(`IGST:           Rs. ${inv.igstTotal.toFixed(2)}`, 9, false, 40, 13);
  } else {
    push(`CGST:           Rs. ${inv.cgstTotal.toFixed(2)}   |   SGST: Rs. ${inv.sgstTotal.toFixed(2)}`, 9, false, 40, 13);
  }
  push(`Round Off:      Rs. ${inv.roundOff.toFixed(2)}`, 9, false, 40, 15);
  push(`GRAND TOTAL:    Rs. ${inv.grandTotal.toFixed(2)}   (${inv.paymentMethod} - ${inv.paymentStatus})`, 11, true, 40, 18);
  push(inv.invoiceFooter.slice(0, 90), 8, false, 40, 12);

  const streamOps = lines
    .filter((l) => l.y >= 40)
    .map((l) => {
      const font = l.bold ? '/F2' : '/F1';
      return `BT ${font} ${l.size} Tf ${l.x ?? 40} ${l.y} Td (${escapePdfText(l.text)}) Tj ET`;
    })
    .join('\n');

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(streamOps, 'utf8')} >> stream\n${streamOps}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj',
    '6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >> endobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${obj}\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
