"use client";

import * as React from "react";
import { Toaster } from "sonner";
import { usePosStore } from "@/store/usePosStore";
import { apiRegistry } from "@/services/api/endpoints";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const darkMode = usePosStore((s) => s.darkMode);

  React.useEffect(() => {
    const handleAuthExpired = () => {
      usePosStore.getState().clearAuthenticatedUser();
      if (window.location.pathname !== "/login") window.location.replace("/login");
    };
    window.addEventListener("pos:auth-expired", handleAuthExpired);
    return () => window.removeEventListener("pos:auth-expired", handleAuthExpired);
  }, []);

  React.useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  React.useEffect(() => {
    let cancelled = false;
    const token = sessionStorage.getItem("pos_access_token");
    if (!token) {
      usePosStore.getState().clearAuthenticatedUser();
      return;
    }
    apiRegistry.auth.me()
      .then((user) => { if (!cancelled) usePosStore.getState().setAuthenticatedUser(user); })
      .catch(() => { sessionStorage.removeItem("pos_access_token"); if (!cancelled) usePosStore.getState().clearAuthenticatedUser(); });
    return () => { cancelled = true; };
  }, []);

  return (
    <>
      {children}
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}
