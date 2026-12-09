"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronRight, Store, X } from "lucide-react";
import { SIDEBAR_NAV } from "@/components/navigation/navConfig";
import { usePosStore } from "@/store/usePosStore";
import { cn } from "@/utils/cn";

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const hasPermission = usePosStore((s) => s.hasPermission);
  const storeName = usePosStore((s) => s.settings.storeName);

  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>({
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

  // Automatically expand the active group matching the current route
  React.useEffect(() => {
    for (const group of SIDEBAR_NAV) {
      if (group.children?.some((c) => pathname === c.href || pathname.startsWith(c.href + "/"))) {
        setOpenGroups((prev) => ({ ...prev, [group.id]: true }));
      }
    }
  }, [pathname]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const navContent = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
        <Link href="/dashboard" className="flex items-center gap-3 min-w-0" onClick={onCloseMobile}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-white">{storeName}</p>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
              POS &amp; Barcode ERP
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1.5 text-slate-300 hover:bg-sidebar-accent hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        {SIDEBAR_NAV.map((group) => {
          if (group.permission && !hasPermission(group.permission)) {
            return null;
          }

          if (group.children) {
            const visibleChildren = group.children.filter(
              (c) => !c.permission || hasPermission(c.permission)
            );
            if (visibleChildren.length === 0) return null;

            const isGroupActive = visibleChildren.some(
              (c) => pathname === c.href || pathname.startsWith(c.href + "/")
            );
            const isOpen = Boolean(openGroups[group.id]);
            const Icon = group.icon;

            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors",
                    isGroupActive
                      ? "bg-sidebar-accent text-white font-semibold"
                      : "text-slate-200 hover:bg-sidebar-accent/70 hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-[18px] w-[18px] shrink-0 text-slate-300" />
                    <span className="truncate">{group.label}</span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-300" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  )}
                </button>

                {isOpen && (
                  <div className="ml-4 space-y-1 border-l border-sidebar-border pl-3 pt-0.5">
                    {visibleChildren.map((child) => {
                      const active = pathname === child.href;
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          onClick={onCloseMobile}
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

          const Icon = group.icon;
          const active = group.href ? pathname === group.href : false;
          return (
            <Link
              key={group.id}
              href={group.href || "/dashboard"}
              onClick={onCloseMobile}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2.5 text-[15px] font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                  : "text-slate-200 hover:bg-sidebar-accent/70 hover:text-white"
              )}
            >
              <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-white" : "text-slate-300")} />
              <span className="truncate">{group.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border px-4 py-3 text-sm text-slate-300">
        <div className="flex items-center justify-between">
          <span>Durozen POS v1.0</span>
          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-300">
            Mock Mode
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-sidebar-border lg:block no-print">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div className="fixed inset-0 bg-slate-950/60" onClick={onCloseMobile} />
          <div className="relative z-10 w-72 max-w-[85vw]">{navContent}</div>
        </div>
      )}
    </>
  );
}
