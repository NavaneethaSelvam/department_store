"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePosStore } from "@/store/usePosStore";

export default function HomePage() {
  const router = useRouter();
  const currentUserId = usePosStore((s) => s.currentUserId);

  useEffect(() => {
    router.replace(currentUserId ? "/dashboard" : "/login");
  }, [currentUserId, router]);

  return null;
}
