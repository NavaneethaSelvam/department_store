"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { AuditLog, AuditModule } from "@/types";
import { formatDateTime } from "@/utils/format";
import { exportToExcel } from "@/utils/export";
import { DATA_MODE } from "@/services/api/client";
import { apiRegistry } from "@/services/api/endpoints";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const MODULES: AuditModule[] = [
  "AUTH",
  "PRODUCTS",
  "CATEGORIES",
  "BRANDS",
  "BARCODE",
  "POS",
  "INVOICES",
  "PAYMENTS",
  "PURCHASES",
  "INVENTORY",
  "CUSTOMERS",
  "SUPPLIERS",
  "RETURNS",
  "EXPENSES",
  "USERS",
  "SETTINGS",
];

export default function AuditLogsPage() {
  const mockAuditLogs = usePosStore((s) => s.auditLogs);
  const [apiLogs, setApiLogs] = React.useState<AuditLog[]>([]);
  const [loading, setLoading] = React.useState(DATA_MODE === "api");
  const [moduleFilter, setModuleFilter] = React.useState<"ALL" | AuditModule>("ALL");
  const [dateFilter, setDateFilter] = React.useState("");

  const loadLogs = React.useCallback(async () => {
    if (DATA_MODE !== "api") return;
    setLoading(true);
    try {
      const res = await apiRegistry.audit.list({
        module: moduleFilter === "ALL" ? undefined : moduleFilter,
        fromDate: dateFilter || undefined,
        toDate: dateFilter || undefined,
        limit: 100,
      });
      setApiLogs(res.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load audit logs");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, moduleFilter]);

  React.useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filtered = React.useMemo(() => {
    if (DATA_MODE === "api") return apiLogs;
    return mockAuditLogs.filter((log) => {
      if (moduleFilter !== "ALL" && log.module !== moduleFilter) return false;
      if (dateFilter && log.createdAt.slice(0, 10) !== dateFilter) return false;
      return true;
    });
  }, [apiLogs, dateFilter, mockAuditLogs, moduleFilter]);

  const columns: ColumnDef<AuditLog>[] = [
    {
      accessorKey: "createdAt",
      header: "Date & Time",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {formatDateTime(row.original.createdAt)}
        </span>
      ),
    },
    {
      accessorKey: "userName",
      header: "User",
      cell: ({ row }) => (
        <div>
          <p className="text-[15px] font-semibold">{row.original.userName}</p>
          <p className="text-xs text-muted-foreground">{row.original.roleId}</p>
        </div>
      ),
    },
    {
      accessorKey: "module",
      header: "Module",
      cell: ({ row }) => <Badge variant="secondary">{row.original.module}</Badge>,
    },
    {
      accessorKey: "action",
      header: "Action",
      cell: ({ row }) => (
        <span className="font-mono text-sm font-medium text-primary">{row.original.action}</span>
      ),
    },
    {
      accessorKey: "reference",
      header: "Reference",
      cell: ({ row }) => <span className="font-mono text-sm">{row.original.reference}</span>,
    },
    {
      accessorKey: "details",
      header: "Details",
      cell: ({ row }) => <p className="max-w-md text-sm text-muted-foreground">{row.original.details}</p>,
    },
  ];

  const handleExport = () => {
    exportToExcel(
      filtered.map((l) => ({
        Timestamp: formatDateTime(l.createdAt),
        User: l.userName,
        Role: l.roleId,
        Module: l.module,
        Action: l.action,
        Reference: l.reference,
        Details: l.details,
      })),
      "audit-logs",
      "Audit Trail"
    );
    toast.success("Exported Audit Logs to Excel");
  };

  return (
    <PermissionGuard permission="audit.view">
      <div className="space-y-5">
        <PageHeader
          title="Security & Audit Logs"
          description="Immutable trail of user logins, billing transactions, product updates, stock adjustments, cancellations, and refunds."
          breadcrumbs={[{ label: "Audit Logs" }]}
          actions={
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </Button>
          }
        />

        <DataTable
          columns={columns}
          data={filtered}
          isLoading={loading && filtered.length === 0}
          searchPlaceholder="Search by user, action, reference, or details..."
          toolbarExtras={
            <div className="flex flex-wrap gap-2">
              <Input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Select
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value as "ALL" | AuditModule)}
                className="w-44"
              >
                <option value="ALL">All Modules</option>
                {MODULES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
          }
        />
      </div>
    </PermissionGuard>
  );
}
