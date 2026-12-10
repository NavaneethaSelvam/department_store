import { BarcodePrintJob, SaleInvoice, StoreSettings } from "@/types";

export interface PrintExecutionResult {
  ok: boolean;
  mode: "BROWSER" | "USB_BRIDGE" | "NETWORK";
  message: string;
}

/**
 * Hardware Printing Adapter Layer (SRS Sections 7 & 17).
 * Isolates browser printing from physical USB / Network thermal & label printer bridges
 * and handles printer disconnection gracefully.
 */
export const printerAdapter = {
  async testPrinterConnection(
    connection: "BROWSER" | "USB_BRIDGE" | "NETWORK",
    endpoint?: string
  ): Promise<PrintExecutionResult> {
    if (connection === "BROWSER") {
      return {
        ok: true,
        mode: "BROWSER",
        message: "Browser Print Spooler ready (use print dialog to select installed OS printer).",
      };
    }

    if (!endpoint) {
      return {
        ok: false,
        mode: connection,
        message: "Printer bridge endpoint URL is not configured in Settings.",
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${endpoint.replace(/\/$/, "")}/health`, {
        method: "GET",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        return {
          ok: true,
          mode: connection,
          message: `Connected to print bridge at ${endpoint}.`,
        };
      }
      return {
        ok: false,
        mode: connection,
        message: `Print bridge returned HTTP ${res.status}. Check printer power and drivers.`,
      };
    } catch {
      return {
        ok: false,
        mode: connection,
        message: `Local/Network print bridge unreachable at ${endpoint}. Falling back to Browser Print Preview is available.`,
      };
    }
  },

  async printLabels(
    job: BarcodePrintJob,
    settings: StoreSettings
  ): Promise<PrintExecutionResult> {
    const conn = settings.printerConfig.labelPrinterConnection;
    if (conn === "BROWSER") {
      if (typeof window !== "undefined") {
        setTimeout(() => window.print(), 150);
      }
      return {
        ok: true,
        mode: "BROWSER",
        message: `Sent ${job.totalLabels} label(s) (${job.template}) to browser print dialog.`,
      };
    }

    const endpoint = settings.printerConfig.labelPrinterEndpoint;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${endpoint.replace(/\/$/, "")}/print/labels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(job),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return {
        ok: true,
        mode: conn,
        message: `Printed ${job.totalLabels} label(s) on ${settings.printerConfig.labelPrinterName}.`,
      };
    } catch {
      return {
        ok: false,
        mode: conn,
        message: `${settings.printerConfig.labelPrinterName} is disconnected or bridge offline. Please use Browser Print Preview or reconnect hardware.`,
      };
    }
  },

  async printReceipt(
    invoice: SaleInvoice,
    settings: StoreSettings
  ): Promise<PrintExecutionResult> {
    const conn = settings.printerConfig.receiptPrinterConnection;
    if (conn === "BROWSER") {
      if (typeof window !== "undefined") {
        document.body.classList.add("invoice-print-active");
        try {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          });
          await document.fonts.ready;
          window.print();
        } finally {
          document.body.classList.remove("invoice-print-active");
        }
      }
      return {
        ok: true,
        mode: "BROWSER",
        message: `Opened print dialog for ${invoice.invoiceNumber} (${settings.printerConfig.receiptWidth}).`,
      };
    }

    return {
      ok: false,
      mode: conn,
      message: `${settings.printerConfig.receiptPrinterName} bridge offline. Use Browser Print or PDF Export.`,
    };
  },
};
