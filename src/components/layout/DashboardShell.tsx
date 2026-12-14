
"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { usePosStore } from "@/store/usePosStore";
import { DATA_MODE } from "@/services/api/client";
import { Skeleton } from "@/components/ui/skeleton";
import { SIDEBAR_NAV } from "@/components/navigation/navConfig";

export function DashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const currentUserId = usePosStore((s) => s.currentUserId);
  const authInitialized = usePosStore((s) => s.authInitialized);

  const currentRoleId = usePosStore(
    (s) => s.getCurrentUser()?.roleId ?? null
  );

  const hasPermission = usePosStore((s) => s.hasPermission);

  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);
  const ready = hydrated && (DATA_MODE !== "api" || authInitialized);

  React.useEffect(() => {
    setHydrated(true);
  }, []);

  const requiredPermission = React.useMemo(() => {
    for (const group of SIDEBAR_NAV) {
      if (
        group.href &&
        (pathname === group.href ||
          pathname.startsWith(`${group.href}/`))
      ) {
        return group.permission;
      }

      const child = group.children?.find(
        (item) =>
          pathname === item.href ||
          pathname.startsWith(`${item.href}/`)
      );

      if (child) {
        return child.permission ?? group.permission;
      }
    }

    return undefined;
  }, [pathname]);

  React.useEffect(() => {
    if (ready && !currentUserId) {
      router.replace("/login");
    }
  }, [ready, currentUserId, router]);

  React.useEffect(() => {
    if (
      ready &&
      currentUserId &&
      requiredPermission &&
      !hasPermission(requiredPermission)
    ) {
      router.replace(
        currentRoleId === "CASHIER" ? "/pos" : "/dashboard"
      );
    }
  }, [
    ready,
    currentUserId,
    currentRoleId,
    hasPermission,
    requiredPermission,
    router,
  ]);

  if (!ready) {
    return (
      <div className="flex min-h-screen bg-background p-6">
        <div className="w-full space-y-4">
          <Skeleton className="h-12 w-full" />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>

          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  }

  if (!currentUserId) return null;

  if (
    requiredPermission &&
    !hasPermission(requiredPermission)
  ) {
    return null;
  }

  return (
    <div
      className={`flex h-screen w-full min-w-0 bg-background text-foreground ${
        sidebarOpen ? "gap-x-1" : "gap-x-0"
      }`}
    >

      {/* Sidebar */}
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Main Content */}
      <div className="flex h-screen min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">

        <Topbar
          sidebarOpen={sidebarOpen}
          onMenuClick={() => setSidebarOpen(true)}
        />

        <main
          className={`w-full min-h-0 min-w-0 flex-1 py-4 pr-4 sm:py-5 sm:pr-5 ${
            sidebarOpen ? "pl-0" : "pl-4 sm:pl-5"
          }`}
        >
          {children}
        </main>

      </div>
    </div>
  );
}
