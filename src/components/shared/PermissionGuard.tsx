"use client";

import * as React from "react";
import Link from "next/link";
import { ShieldOff } from "lucide-react";
import { PermissionKey } from "@/types";
import { usePosStore } from "@/store/usePosStore";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function PermissionGuard({
  permission,
  children,
}: {
  permission: PermissionKey;
  children: React.ReactNode;
}) {
  const hasPermission = usePosStore((s) => s.hasPermission(permission));
  const currentUser = usePosStore((s) => s.getCurrentUser());
  const roles = usePosStore((s) => s.roles);

  if (!hasPermission) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
          <ShieldOff className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-semibold">Access Restricted</h2>
        <p className="mt-2 text-[15px] text-muted-foreground">
          Your current role (
          <strong>{currentUser ? roles[currentUser.roleId]?.name : "Guest"}</strong>) does not have
          permission (<code>{permission}</code>) to access this module.
        </p>
        <p className="mt-2.5 text-sm text-muted-foreground">
          Note: Frontend permission controls mirror SRS RBAC rules; production deployments must also enforce authorization on backend API endpoints.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Link href="/dashboard">
            <Button size="sm">Go to Dashboard</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return <>{children}</>;
}
