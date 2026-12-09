"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Lock, Mail, ShieldCheck, Store } from "lucide-react";
import { toast } from "sonner";
import { loginSchema } from "@/schemas";
import { usePosStore } from "@/store/usePosStore";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { z } from "zod";

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const login = usePosStore((s) => s.login);
  const loginAsRole = usePosStore((s) => s.loginAsRole);
  const users = usePosStore((s) => s.users);
  const roles = usePosStore((s) => s.roles);
  const storeName = usePosStore((s) => s.settings.storeName);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "owner@durozenmart.in",
      password: "password123",
    },
  });

  const onSubmit = (values: LoginFormValues) => {
    const res = login(values.email, values.password);
    if (!res.ok) {
      toast.error(res.error || "Sign in failed");
      return;
    }
    toast.success(`Welcome back, ${res.data?.name}`);
    router.push(res.data?.roleId === "CASHIER" ? "/pos" : "/dashboard");
  };

  const handleQuickLogin = (userId: string) => {
    const res = loginAsRole(userId);
    if (!res.ok) {
      toast.error(res.error || "Cannot sign in");
      return;
    }
    toast.success(`Signed in as ${res.data?.name}`);
    router.push(res.data?.roleId === "CASHIER" ? "/pos" : "/dashboard");
  };

  return (
    <div className="w-full max-w-lg space-y-6">
      <div className="flex flex-col items-center text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md">
          <Store className="h-7 w-7" />
        </div>
        <h1 className="text-[28px] font-bold tracking-tight">{storeName}</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">
          Departmental Store POS &amp; Barcode Management System
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Staff Sign In</CardTitle>
          <CardDescription>
            Enter your store credentials to start your billing or management session.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email" requiredMark>
                Email Address
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input id="email" type="email" className="pl-9" {...register("email")} />
              </div>
              {errors.email && <p className="text-sm font-medium text-destructive">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" requiredMark>
                  Password
                </Label>
                <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input id="password" type="password" className="pl-9" {...register("password")} />
              </div>
              {errors.password && (
                <p className="text-sm font-medium text-destructive">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
              Sign In to POS
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-dashed">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Demo Role Accounts (Frontend Mock Auth)
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {users
            .filter((u) => u.status === "ACTIVE")
            .map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setValue("email", u.email);
                  handleQuickLogin(u.id);
                }}
                className="flex flex-col items-start rounded-md border border-border bg-background p-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
              >
                <span className="text-[15px] font-semibold text-foreground">{u.name}</span>
                <span className="text-sm font-medium text-primary">{roles[u.roleId]?.name}</span>
                <span className="mt-0.5 text-xs text-muted-foreground">{u.email}</span>
              </button>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
