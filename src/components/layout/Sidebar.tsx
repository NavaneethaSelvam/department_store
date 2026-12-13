
"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  X,
} from "lucide-react";

import { SIDEBAR_NAV } from "@/components/navigation/navConfig";
import { usePosStore } from "@/store/usePosStore";
import { cn } from "@/utils/cn";
import { StoreBrand } from "./StoreBrand";
import { DATA_MODE } from "@/services/api/client";

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

const SIDEBAR_WIDTH = "280px";

export function Sidebar({ open, onClose }: SidebarProps) {
  const pathname = usePathname();
  const hasPermission = usePosStore((s) => s.hasPermission);

  const [openGroups, setOpenGroups] = React.useState<
    Record<string, boolean>
  >({
    pos: true,
    products: true,
    barcode: false,
    purchases: false,
    inventory: false,
    customers: false,
    suppliers: false,
    gst: false,
    reports: false,
  });

  // Automatically open the active navigation group.
  React.useEffect(() => {
    for (const group of SIDEBAR_NAV) {
      if (
        group.children?.some(
          (child) =>
            pathname === child.href ||
            pathname.startsWith(child.href + "/")
        )
      ) {
        setOpenGroups((prev) => ({
          ...prev,
          [group.id]: true,
        }));
      }
    }
  }, [pathname]);

  // Close mobile sidebar after navigation.
  React.useEffect(() => {
    if (window.innerWidth < 768) {
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Close sidebar using Escape key.
  React.useEffect(() => {
    if (!open) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [open, onClose]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const renderNavigation = (mobile = false) => (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-sidebar text-sidebar-foreground">

      {/* SIDEBAR HEADER */}
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-sidebar-border px-3">
        <div className="min-w-0 flex-1">
          <StoreBrand variant="sidebar" />
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close sidebar"
          title="Close sidebar"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-sidebar-accent hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* NAVIGATION */}
      <nav className="scrollbar-hide min-h-0 flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden px-3 py-4">
        {SIDEBAR_NAV.map((group) => {
          if (
            group.permission &&
            !hasPermission(group.permission)
          ) {
            return null;
          }

          // GROUP WITH CHILDREN
          if (group.children) {
            const visibleChildren = group.children.filter(
              (child) =>
                !child.permission ||
                hasPermission(child.permission)
            );

            if (visibleChildren.length === 0) return null;

            const isGroupActive = visibleChildren.some(
              (child) =>
                pathname === child.href ||
                pathname.startsWith(child.href + "/")
            );

            const isGroupOpen = Boolean(openGroups[group.id]);
            const Icon = group.icon;

            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isGroupOpen}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors",
                    isGroupActive
                      ? "bg-sidebar-accent font-semibold text-white"
                      : "text-slate-200 hover:bg-sidebar-accent/70 hover:text-white"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-[18px] w-[18px] shrink-0 text-slate-300" />
                    <span className="truncate">{group.label}</span>
                  </span>

                  {isGroupOpen ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-300" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  )}
                </button>

                {/* CHILD LINKS */}
                {isGroupOpen && (
                  <div className="ml-4 space-y-1 border-l border-sidebar-border pl-3 pt-0.5">
                    {visibleChildren.map((child) => {
                      const active = pathname === child.href;

                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          onClick={mobile ? onClose : undefined}
                          className={cn(
                            "block rounded-md px-3 py-2 text-[15px] leading-snug transition-colors",
                            active
                              ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                              : "text-slate-300 hover:bg-sidebar-accent/60 hover:text-white"
                          )}
                        >
                          {child.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          // SINGLE NAVIGATION ITEM
          const Icon = group.icon;

          const active = group.href
            ? pathname === group.href ||
              pathname.startsWith(group.href + "/")
            : false;

          return (
            <Link
              key={group.id}
              href={group.href || "/dashboard"}
              onClick={mobile ? onClose : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors",
                active
                  ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                  : "text-slate-200 hover:bg-sidebar-accent/70 hover:text-white"
              )}
            >
              <Icon
                className={cn(
                  "h-[18px] w-[18px] shrink-0",
                  active ? "text-white" : "text-slate-300"
                )}
              />
              <span className="truncate">{group.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* SIDEBAR FOOTER */}
      <div className="shrink-0 border-t border-sidebar-border px-4 py-3 text-sm text-slate-300">
        <div className="flex items-center justify-between gap-2">
          <span>Durozen POS v1.0</span>

          <span className={DATA_MODE === "mock" ? "rounded bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-300" : "rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-medium text-emerald-300"}>
            {DATA_MODE === "mock" ? "Mock Mode" : "API Mode"}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* DESKTOP SIDEBAR */}
      <aside
        aria-hidden={!open}
        className={cn(
          "no-print sticky top-0 hidden h-screen min-h-0 shrink-0 overflow-hidden border-r border-background md:block",
          "transition-[width,flex-basis] duration-200 ease-in-out"
        )}
        style={{
          width: open ? SIDEBAR_WIDTH : "0px",
          minWidth: open ? SIDEBAR_WIDTH : "0px",
          maxWidth: open ? SIDEBAR_WIDTH : "0px",
          flex: open ? `0 0 ${SIDEBAR_WIDTH}` : "0 0 0px",
          borderRightWidth: open ? "1px" : "0px",
        }}
      >
        {open && renderNavigation()}
      </aside>

      {/* MOBILE SIDEBAR */}
      {open && (
        <div className="no-print fixed inset-0 top-16 z-50 flex md:hidden">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar overlay"
            className="absolute inset-0 cursor-default bg-slate-950/60"
          />

          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Main navigation"
            className="relative z-10 h-full w-72 max-w-[85vw] shadow-xl"
          >
            {renderNavigation(true)}
          </aside>
        </div>
      )}
    </>
  );
}
