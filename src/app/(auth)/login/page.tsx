"use client";

import * as React from "react";
import Image from "next/image";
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
import { DATA_MODE } from "@/services/api/client";

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const setAuthenticatedUser = usePosStore((s) => s.setAuthenticatedUser);
  const settings = usePosStore((s) => s.settings);

  React.useEffect(() => {
    if (DATA_MODE !== "api") return;
    let active = true;
    void apiRegistry.settings.getPublicBranding()
      .then((branding) => {
        if (active) {
          usePosStore.setState((state) => ({
            settings: { ...state.settings, ...branding },
          }));
        }
      })
      .catch((error) => {
        if (active) {
          toast.error(error instanceof Error ? error.message : "Unable to load store branding");
        }
      });
    return () => {
      active = false;
    };
  }, []);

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
        <div className="mb-3 flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-primary text-primary-foreground shadow-md">
          {settings.storeLogoUrl ? (
            <Image
              src={settings.storeLogoUrl}
              alt={`${settings.storeName} logo`}
              width={64}
              height={64}
              unoptimized
              className="h-full w-full object-contain"
            />
          ) : (
            <Store className="h-7 w-7" />
          )}
        </div>
        <h1 className="text-[28px] font-bold tracking-tight">{settings.storeName}</h1>
        {settings.storeTagline && (
          <p className="mt-1 text-sm text-muted-foreground">{settings.storeTagline}</p>
        )}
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

    
    </div>
  );
}
