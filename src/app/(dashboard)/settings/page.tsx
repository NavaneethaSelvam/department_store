"use client";

import * as React from "react";
import {
  Barcode,
  Building2,
  DatabaseBackup,
  Download,
  Printer,
  RefreshCcw,
  Save,
  Upload,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import {
  BarcodeStandard,
  CostValuationMethod,
  LabelTemplateSize,
  PaymentMethod,
} from "@/types";
import { INDIAN_STATES, LABEL_TEMPLATES, PAYMENT_METHOD_LABELS } from "@/constants";
import { printerAdapter } from "@/services/hardware/printerAdapter";
import { formatDateTime } from "@/utils/format";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { TabsBar } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import Link from "next/link";

export default function SettingsPage() {
  const settings = usePosStore((s) => s.settings);
  const updateSettings = usePosStore((s) => s.updateSettings);
  const exportBackupSnapshot = usePosStore((s) => s.exportBackupSnapshot);
  const restoreBackupSnapshot = usePosStore((s) => s.restoreBackupSnapshot);
  const resetDemoData = usePosStore((s) => s.resetDemoData);

  const [tab, setTab] = React.useState("store");
  const [form, setForm] = React.useState(settings);
  const [taxRatesStr, setTaxRatesStr] = React.useState(settings.taxRates.join(", "));
  const [unitsStr, setUnitsStr] = React.useState(settings.productUnits.join(", "));
  const [resetConfirmOpen, setResetConfirmOpen] = React.useState(false);

  React.useEffect(() => {
    setForm(settings);
    setTaxRatesStr(settings.taxRates.join(", "));
    setUnitsStr(settings.productUnits.join(", "));
  }, [settings]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRates = taxRatesStr
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 28);
    const parsedUnits = unitsStr
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    updateSettings({
      ...form,
      taxRates: parsedRates.length > 0 ? parsedRates : settings.taxRates,
      productUnits: parsedUnits.length > 0 ? parsedUnits : settings.productUnits,
    });
    toast.success("Store settings saved");
  };

  const handleTogglePayment = (method: PaymentMethod) => {
    const exists = form.enabledPaymentMethods.includes(method);
    const next = exists
      ? form.enabledPaymentMethods.filter((m) => m !== method)
      : [...form.enabledPaymentMethods, method];
    setForm({ ...form, enabledPaymentMethods: next });
  };

  const handleTestPrinter = async () => {
    const res = await printerAdapter.testPrinterConnection(
      form.printerConfig.labelPrinterConnection,
      form.printerConfig.labelPrinterEndpoint
    );
    if (res.ok) toast.success(res.message);
    else toast.warning(res.message);
  };

  const handleDownloadBackup = () => {
    const json = exportBackupSnapshot();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `durozen-pos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded JSON backup snapshot");
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = restoreBackupSnapshot(text);
    if (res.ok) toast.success("Backup snapshot restored successfully");
    else toast.error(res.error);
  };

  return (
    <PermissionGuard permission="settings.manage">
      <div className="space-y-5">
        <PageHeader
          title="System Settings & Configuration"
          description="Configure store profile, GSTIN, invoice numbering, tax rates, units, barcode/printer adapters, and backups."
          breadcrumbs={[{ label: "Settings" }]}
          actions={
            <Button onClick={handleSave}>
              <Save className="h-4 w-4" />
              Save All Settings
            </Button>
          }
        />

        <TabsBar
          activeTab={tab}
          onChange={setTab}
          tabs={[
            { id: "store", label: "Store & GSTIN", icon: <Building2 className="h-3.5 w-3.5" /> },
            { id: "tax", label: "Invoice, Tax & Stock" },
            { id: "hardware", label: "Barcode & Printers", icon: <Printer className="h-3.5 w-3.5" /> },
            { id: "payments", label: "Payments & Permissions" },
            { id: "backup", label: "Backup & Restore", icon: <DatabaseBackup className="h-3.5 w-3.5" /> },
          ]}
        />

        <form onSubmit={handleSave} className="space-y-5">
          {tab === "store" && (
            <Card>
              <CardHeader>
                <CardTitle>Store Identity &amp; Tax Registration</CardTitle>
                <CardDescription>Printed on GST invoices and barcode labels</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label requiredMark>Store Name</Label>
                  <Input
                    value={form.storeName}
                    onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Tagline</Label>
                  <Input
                    value={form.storeTagline}
                    onChange={(e) => setForm({ ...form, storeTagline: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Store GSTIN</Label>
                  <Input
                    value={form.gstin}
                    maxLength={15}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Store State (Intra/Inter-State GST)</Label>
                  <Select
                    value={form.storeState}
                    onChange={(e) => setForm({ ...form, storeState: e.target.value })}
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Phone</Label>
                  <Input
                    value={form.storePhone}
                    onChange={(e) => setForm({ ...form, storePhone: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Store Email</Label>
                  <Input
                    value={form.storeEmail}
                    onChange={(e) => setForm({ ...form, storeEmail: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label requiredMark>Store Address</Label>
                  <Textarea
                    value={form.storeAddress}
                    onChange={(e) => setForm({ ...form, storeAddress: e.target.value })}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "tax" && (
            <Card>
              <CardHeader>
                <CardTitle>Invoice Numbering, Tax Slabs, Units &amp; Stock Alerts</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label requiredMark>Invoice Prefix</Label>
                  <Input
                    value={form.invoicePrefix}
                    onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Next Invoice Sequence</Label>
                  <Input
                    type="number"
                    value={form.nextInvoiceNumber}
                    onChange={(e) =>
                      setForm({ ...form, nextInvoiceNumber: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label requiredMark>Currency Symbol</Label>
                  <Input
                    value={form.currencySymbol}
                    onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Configured GST Tax Rates (% comma-separated)</Label>
                  <Input value={taxRatesStr} onChange={(e) => setTaxRatesStr(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Cost Valuation Method</Label>
                  <Select
                    value={form.costValuationMethod}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        costValuationMethod: e.target.value as CostValuationMethod,
                      })
                    }
                  >
                    <option value="WEIGHTED_AVG">Weighted Average Cost</option>
                    <option value="LATEST_PURCHASE">Latest Purchase Price</option>
                    <option value="FIFO">FIFO (First-In First-Out)</option>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Product Units (comma-separated)</Label>
                  <Input value={unitsStr} onChange={(e) => setUnitsStr(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Default Low Stock</Label>
                    <Input
                      type="number"
                      value={form.defaultLowStockThreshold}
                      onChange={(e) =>
                        setForm({ ...form, defaultLowStockThreshold: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Expiry Alert (Days)</Label>
                    <Input
                      type="number"
                      value={form.expiryAlertDays}
                      onChange={(e) =>
                        setForm({ ...form, expiryAlertDays: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "hardware" && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Barcode className="h-4 w-4 text-primary" />
                  Barcode Standards &amp; Hardware Printer Adapters
                </CardTitle>
                <CardDescription>
                  Hardware printing uses an adapter layer supporting browser print, local USB print bridge, or network printer endpoints.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Default Barcode Format</Label>
                  <Select
                    value={form.defaultBarcodeFormat}
                    onChange={(e) =>
                      setForm({ ...form, defaultBarcodeFormat: e.target.value as BarcodeStandard })
                    }
                  >
                    <option value="CODE128">Code 128 (Internal Store)</option>
                    <option value="EAN13">EAN-13</option>
                    <option value="EAN8">EAN-8</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Default Label Dimensions</Label>
                  <Select
                    value={form.defaultLabelSize}
                    onChange={(e) =>
                      setForm({ ...form, defaultLabelSize: e.target.value as LabelTemplateSize })
                    }
                  >
                    {Object.values(LABEL_TEMPLATES).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Barcode Label Printer Name</Label>
                  <Input
                    value={form.printerConfig.labelPrinterName}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        printerConfig: { ...form.printerConfig, labelPrinterName: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Label Printer Connection Mode</Label>
                  <Select
                    value={form.printerConfig.labelPrinterConnection}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        printerConfig: {
                          ...form.printerConfig,
                          labelPrinterConnection: e.target.value as "BROWSER" | "USB_BRIDGE" | "NETWORK",
                        },
                      })
                    }
                  >
                    <option value="BROWSER">Browser Print Dialog</option>
                    <option value="USB_BRIDGE">USB Local Print Bridge</option>
                    <option value="NETWORK">Network Printer Bridge</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Print Bridge Endpoint URL</Label>
                  <div className="flex gap-2">
                    <Input
                      value={form.printerConfig.labelPrinterEndpoint}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          printerConfig: {
                            ...form.printerConfig,
                            labelPrinterEndpoint: e.target.value,
                          },
                        })
                      }
                    />
                    <Button type="button" variant="outline" size="sm" onClick={handleTestPrinter}>
                      <Wifi className="h-3.5 w-3.5" />
                      Test
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Thermal Receipt Width</Label>
                  <Select
                    value={form.printerConfig.receiptWidth}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        printerConfig: {
                          ...form.printerConfig,
                          receiptWidth: e.target.value as "58mm" | "80mm",
                        },
                      })
                    }
                  >
                    <option value="80mm">80mm Thermal Receipt</option>
                    <option value="58mm">58mm Compact Thermal Receipt</option>
                  </Select>
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "payments" && (
            <Card>
              <CardHeader>
                <CardTitle>Enabled Payment Methods &amp; Cashier Authorization Limits</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <Label>Active POS Payment Methods</Label>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
                      <div
                        key={method}
                        className="flex items-center justify-between rounded-md border border-border p-2.5 text-xs"
                      >
                        <span>{PAYMENT_METHOD_LABELS[method]}</span>
                        <Switch
                          checked={form.enabledPaymentMethods.includes(method)}
                          onCheckedChange={() => handleTogglePayment(method)}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-border pt-4">
                  <div className="space-y-1.5">
                    <Label>Cashier Self-Approved Discount Limit (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={form.cashierMaxDiscountPercent}
                      onChange={(e) =>
                        setForm({ ...form, cashierMaxDiscountPercent: Number(e.target.value) })
                      }
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Discounts above this threshold require Manager/Owner PIN authorization in POS.
                    </p>
                  </div>
                  <div className="flex items-end">
                    <Link href="/users">
                      <Button type="button" variant="outline">
                        Manage Staff Roles &amp; Permissions
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "backup" && (
            <Card>
              <CardHeader>
                <CardTitle>Data Backup &amp; Restoration</CardTitle>
                <CardDescription>
                  Frontend client state snapshot backup/restore. Production PostgreSQL automated backups integrate via backend REST endpoints.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <p className="text-muted-foreground">
                  Last Snapshot Exported:{" "}
                  <strong className="text-foreground">
                    {formatDateTime(settings.lastBackupAt)}
                  </strong>
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button type="button" onClick={handleDownloadBackup}>
                    <Download className="h-4 w-4" />
                    Export Backup Snapshot (.json)
                  </Button>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-4 py-2 font-medium hover:bg-accent">
                    <Upload className="h-4 w-4" />
                    <span>Restore Backup Snapshot</span>
                    <input
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={handleRestoreFile}
                    />
                  </label>

                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => setResetConfirmOpen(true)}
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Reset Demo Dataset
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </form>

        <ConfirmDialog
          open={resetConfirmOpen}
          onClose={() => setResetConfirmOpen(false)}
          onConfirm={() => {
            resetDemoData();
            toast.success("Store dataset reset to initial SRS demo data");
          }}
          title="Reset Store Data to Initial Demo State?"
          description="This clears local browser changes and restores the default Durozen Fresh Mart seed dataset."
          confirmLabel="Reset Data"
          variant="danger"
        />
      </div>
    </PermissionGuard>
  );
}
