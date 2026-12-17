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

function decodeJpegDataUrl(value?: string): { data: Buffer; width: number; height: number } | undefined {
  const match = value?.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return undefined;
  const data = Buffer.from(match[1], 'base64');
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) {
    throw new Error('Store logo is not a valid JPEG image');
  }

  const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 3 < data.length) {
    if (data[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = data[offset + 1];
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > data.length) break;
    const segmentLength = data.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > data.length) break;
    if (frameMarkers.has(marker) && segmentLength >= 7) {
      return {
        data,
        height: data.readUInt16BE(offset + 3),
        width: data.readUInt16BE(offset + 5),
      };
    }
    offset += segmentLength;
  }

  throw new Error('Store logo JPEG is missing image dimensions');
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
  storeLogoUrl?: string;
  invoiceFooter: string;
  customerName: string;
  customerMobile?: string;
  customerGstin?: string;
  cashierName: string;
  isInterState: boolean;
  items: Array<{
    name: string;
    variantLabel?: string;
    sku: string;
    hsnCode: string;
    quantity: number;
    returnedQty?: number;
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
  const logo = decodeJpegDataUrl(inv.storeLogoUrl);
  const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const items = inv.items.map((item) => {
    const returnedQty = Math.min(item.quantity, Math.max(0, item.returnedQty ?? 0));
    const quantity = Math.max(0, item.quantity - returnedQty);
    const scale = (amount: number) =>
      item.quantity > 0 ? roundMoney((amount * quantity) / item.quantity) : 0;

    return {
      ...item,
      returnedQty,
      quantity,
      itemDiscountAmount: scale(item.itemDiscountAmount),
      taxableAmount: scale(item.taxableAmount),
      cgstAmount: scale(item.cgstAmount),
      sgstAmount: scale(item.sgstAmount),
      igstAmount: scale(item.igstAmount),
      lineTotal: scale(item.lineTotal),
    };
  });
  const grossSubtotal = roundMoney(
    items.reduce((sum, item) => sum + roundMoney(item.unitPrice * item.quantity), 0),
  );
  const taxableTotal = roundMoney(items.reduce((sum, item) => sum + item.taxableAmount, 0));
  const cgstTotal = roundMoney(items.reduce((sum, item) => sum + item.cgstAmount, 0));
  const sgstTotal = roundMoney(items.reduce((sum, item) => sum + item.sgstAmount, 0));
  const igstTotal = roundMoney(items.reduce((sum, item) => sum + item.igstAmount, 0));
  const rawTotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const totalDiscount = roundMoney(grossSubtotal - rawTotal);
  const grandTotal = Math.max(0, Math.round(rawTotal));
  const roundOff = roundMoney(grandTotal - rawTotal);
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

  items.slice(0, 32).forEach((item, idx) => {
    const itemLabel = item.variantLabel ? `${item.name} - ${item.variantLabel}` : item.name;
    const label = `${itemLabel} (${item.hsnCode})`.slice(0, 30).padEnd(30, ' ');
    const qtyText = item.returnedQty > 0
      ? `${item.quantity} RET:${item.returnedQty}`
      : String(item.quantity);
    const qty = qtyText.slice(0, 9).padStart(9, ' ');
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
  push(`Taxable Amount: Rs. ${taxableTotal.toFixed(2)}`, 9, false, 40, 13);
  push(`Total Discount: Rs. ${totalDiscount.toFixed(2)}`, 9, false, 40, 13);
  if (inv.isInterState) {
    push(`IGST:           Rs. ${igstTotal.toFixed(2)}`, 9, false, 40, 13);
  } else {
    push(`CGST:           Rs. ${cgstTotal.toFixed(2)}   |   SGST: Rs. ${sgstTotal.toFixed(2)}`, 9, false, 40, 13);
  }
  push(`Gross Subtotal: Rs. ${grossSubtotal.toFixed(2)}`, 9, false, 40, 13);
  push(`Round Off:      Rs. ${roundOff.toFixed(2)}`, 9, false, 40, 15);
  push(`GRAND TOTAL:    Rs. ${grandTotal.toFixed(2)}   (${inv.paymentMethod} - ${inv.paymentStatus})`, 11, true, 40, 18);
  push(inv.invoiceFooter.slice(0, 90), 8, false, 40, 12);

  let streamOps = lines
    .filter((l) => l.y >= 40)
    .map((l) => {
      const font = l.bold ? '/F2' : '/F1';
      return `BT ${font} ${l.size} Tf ${l.x ?? 40} ${l.y} Td (${escapePdfText(l.text)}) Tj ET`;
    })
    .join('\n');

  if (logo) {
    const scale = Math.min(48 / logo.width, 48 / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    streamOps += `\nq ${width} 0 0 ${height} ${545 - width} 778 cm /Im1 Do Q`;
  }

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> ${logo ? '/XObject << /Im1 7 0 R >> ' : ''}>> >> endobj`,
    `4 0 obj << /Length ${Buffer.byteLength(streamOps, 'utf8')} >> stream\n${streamOps}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj',
    '6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >> endobj',
  ];
  if (logo) {
    objects.push(
      `7 0 obj << /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.data.length} >> stream\n${logo.data.toString('latin1')}\nendstream endobj`,
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${obj}\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}
