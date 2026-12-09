"use client";

import * as React from "react";
import { Toaster } from "sonner";
import { usePosStore } from "@/store/usePosStore";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const darkMode = usePosStore((s) => s.darkMode);

  React.useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  return (
    <>
      {children}
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}
