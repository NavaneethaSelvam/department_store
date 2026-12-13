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
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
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
  const [saving, setSaving] = React.useState(false);

  const [gstConfig, setGstConfig] = React.useState<{
    legalName: string;
    isCompositionScheme: boolean;
    defaultTaxInclusive: boolean;
    roundingMode: "NEAREST_RUPEE" | "EXACT_PAISE";
  }>({
    legalName: settings.storeName,
    isCompositionScheme: false,
    defaultTaxInclusive: true,
    roundingMode: "NEAREST_RUPEE",
  });

  React.useEffect(() => {
    if (DATA_MODE !== "api") return;
    void Promise.all([apiRegistry.settings.get(), apiRegistry.settings.getGst()])
      .then(([liveSettings, liveGst]) => {
        usePosStore.setState((s) => ({ settings: { ...s.settings, ...liveSettings } }));
        setForm((prev) => ({ ...prev, ...liveSettings }));
        setTaxRatesStr(liveSettings.taxRates.join(", "));
        setUnitsStr(liveSettings.productUnits.join(", "));
        setGstConfig({
          legalName: String(liveGst.legalName ?? liveSettings.storeName),
          isCompositionScheme: Boolean(liveGst.isCompositionScheme),
          defaultTaxInclusive: liveGst.defaultTaxInclusive !== false,
          roundingMode: (liveGst.roundingMode as "NEAREST_RUPEE" | "EXACT_PAISE") || "NEAREST_RUPEE",
        });
      })
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Failed to load store settings");
      });
  }, []);

  React.useEffect(() => {
    setForm(settings);
    setTaxRatesStr(settings.taxRates.join(", "));
    setUnitsStr(settings.productUnits.join(", "));
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRates = taxRatesStr
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 28);
    const parsedUnits = unitsStr
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const nextTaxRates = parsedRates.length > 0 ? parsedRates : settings.taxRates;
    const nextUnits = parsedUnits.length > 0 ? parsedUnits : settings.productUnits;
    const stateCode = (form.storeStateCode || form.gstin.slice(0, 2) || "29").trim();

    if (DATA_MODE === "api") {
      setSaving(true);
      try {
        const updatedSettings = await apiRegistry.settings.update({
          storeName: form.storeName,
          storeTagline: form.storeTagline,
          storeLogoUrl: form.storeLogoUrl || null,
          storeAddress: form.storeAddress,
          storeState: form.storeState,
          storeStateCode: stateCode,
          storePhone: form.storePhone,
          storeEmail: form.storeEmail,
          gstin: form.gstin,
          invoicePrefix: form.invoicePrefix,
          nextInvoiceNumber: Number(form.nextInvoiceNumber),
          invoiceFooter: form.invoiceFooter || "",
          currencySymbol: form.currencySymbol,
          currencyCode: form.currencyCode,
          taxRates: nextTaxRates,
          productUnits: nextUnits,
          defaultBarcodeFormat: form.defaultBarcodeFormat,
          defaultLabelSize: form.defaultLabelSize,
          labelShowStoreName: form.labelShowStoreName,
          labelShowSku: form.labelShowSku,
          printerConfig: form.printerConfig,
          enabledPaymentMethods: form.enabledPaymentMethods,
          cashierMaxDiscountPercent: Number(form.cashierMaxDiscountPercent ?? 20),
          defaultLowStockThreshold: Number(form.defaultLowStockThreshold),
          expiryAlertDays: Number(form.expiryAlertDays),
          costValuationMethod: form.costValuationMethod,
        } as Partial<typeof settings>);

        await apiRegistry.settings.updateGst({
          gstin: form.gstin,
          legalName: gstConfig.legalName || form.storeName,
          stateName: form.storeState,
          stateCode,
          isCompositionScheme: gstConfig.isCompositionScheme,
          defaultTaxInclusive: gstConfig.defaultTaxInclusive,
          supportedRates: nextTaxRates,
          roundingMode: gstConfig.roundingMode,
        });

        usePosStore.setState((s) => ({ settings: { ...s.settings, ...updatedSettings } }));
        toast.success("Store & GST settings saved to PostgreSQL");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to save settings");
      } finally {
        setSaving(false);
      }
      return;
    }

    updateSettings({
      ...form,
      storeStateCode: stateCode,
      taxRates: nextTaxRates,
      productUnits: nextUnits,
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
            <Button onClick={(e) => void handleSave(e)} isLoading={saving} disabled={saving}>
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

        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {tab === "store" && (
            <Card>
              <CardHeader>
                <CardTitle>Store Identity &amp; Tax Registration</CardTitle>
                <CardDescription>Printed on GST invoices and barcode labels (historical invoices preserve their issuance snapshot)</CardDescription>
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
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setForm({
                        ...form,
                        gstin: val,
                        storeStateCode: /^\d{2}/.test(val) ? val.slice(0, 2) : form.storeStateCode,
                      });
                    }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label requiredMark>Store State</Label>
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
                    <Label requiredMark>State Code</Label>
                    <Input
                      value={form.storeStateCode || form.gstin.slice(0, 2)}
                      maxLength={2}
                      onChange={(e) =>
                        setForm({ ...form, storeStateCode: e.target.value.replace(/\D/g, "").slice(0, 2) })
                      }
                      placeholder="29"
                    />
                  </div>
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
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Invoice Footer Note</Label>
                  <Input
                    value={form.invoiceFooter || ""}
                    onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
                    placeholder="Thank you for shopping with us! Goods once sold will be exchanged within 7 days with original bill."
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

                {DATA_MODE === "api" && (
                  <>
                    <div className="space-y-1.5">
                      <Label>Legal Registered Name</Label>
                      <Input
                        value={gstConfig.legalName}
                        onChange={(e) => setGstConfig({ ...gstConfig, legalName: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>GST Rounding Mode</Label>
                      <Select
                        value={gstConfig.roundingMode}
                        onChange={(e) =>
                          setGstConfig({
                            ...gstConfig,
                            roundingMode: e.target.value as "NEAREST_RUPEE" | "EXACT_PAISE",
                          })
                        }
                      >
                        <option value="NEAREST_RUPEE">Nearest Rupee</option>
                        <option value="EXACT_PAISE">Exact Paise</option>
                      </Select>
                    </div>
                    <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-xs">
                      <span>Tax-Inclusive Retail Pricing</span>
                      <Switch
                        checked={gstConfig.defaultTaxInclusive}
                        onCheckedChange={(v) =>
                          setGstConfig({ ...gstConfig, defaultTaxInclusive: v })
                        }
                      />
                    </div>
                  </>
                )}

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
                    <Label>Cashier Bill Discount Limit (%)</Label>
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
                      POS rejects percentage bill discounts above this limit unless user holds restricted discount permission.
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
                  {DATA_MODE === "api"
                    ? "Production PostgreSQL persistence is active. Automated DB backups are managed outside the browser."
                    : "Frontend client state snapshot backup/restore for offline mode."}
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
                    Export Client Snapshot (.json)
                  </Button>

                  {DATA_MODE !== "api" && (
                    <>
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
                    </>
                  )}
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
