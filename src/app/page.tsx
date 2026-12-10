"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePosStore } from "@/store/usePosStore";

export default function HomePage() {
  const router = useRouter();
  const currentUserId = usePosStore((s) => s.currentUserId);
  const currentRoleId = usePosStore((s) => s.getCurrentUser()?.roleId ?? null);

  useEffect(() => {
    router.replace(
      currentUserId ? (currentRoleId === "CASHIER" ? "/pos" : "/dashboard") : "/login"
    );
  }, [currentUserId, currentRoleId, router]);

  return null;
}
