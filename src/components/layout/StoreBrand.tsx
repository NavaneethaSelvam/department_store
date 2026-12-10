
"use client";

import Link from "next/link";
import { Store } from "lucide-react";
import { usePosStore } from "@/store/usePosStore";

interface StoreBrandProps {
  variant?: "header" | "sidebar";
}

export function StoreBrand({ variant = "header" }: StoreBrandProps) {
  const storeName = usePosStore((s) => s.settings.storeName);
  const nameColor =
    variant === "sidebar" ? "text-white" : "text-foreground";

  return (
    <Link
      href="/dashboard"
      title={storeName}
      className="flex min-w-0 items-center gap-2"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <Store className="h-5 w-5" />
      </div>

      <span
        className={`min-w-0 truncate text-sm font-bold tracking-tight sm:max-w-none sm:text-base ${nameColor}`}
      >
        {storeName}
      </span>
    </Link>
  );
}
