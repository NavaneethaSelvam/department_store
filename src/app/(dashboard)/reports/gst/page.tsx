import GstSummaryPage from "@/app/(dashboard)/gst/summary/page";
import { PermissionGuard } from "@/components/shared/PermissionGuard";

export default function GstReportsPage() {
  return (
    <PermissionGuard permission="reports.gst">
      <GstSummaryPage />
    </PermissionGuard>
  );
}
