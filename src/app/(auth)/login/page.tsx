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
import { apiRegistry } from "@/services/api/endpoints";

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const setAuthenticatedUser = usePosStore((s) => s.setAuthenticatedUser);
  const storeName = usePosStore((s) => s.settings.storeName);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const result = await apiRegistry.auth.login(values);
      sessionStorage.setItem("pos_access_token", result.accessToken);
      setAuthenticatedUser(result.user);
      toast.success(`Welcome back, ${result.user.name}`);
      router.push(result.user.roleId === "CASHIER" ? "/pos" : "/dashboard");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Sign in failed");
    }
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
            Secure Staff Access
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Sign in with the credentials assigned to you by your store administrator. Access and navigation are controlled by your backend role and permissions.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
