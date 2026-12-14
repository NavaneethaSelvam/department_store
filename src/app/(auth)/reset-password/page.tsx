"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { resetPasswordSchema } from "@/schemas";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DATA_MODE } from "@/services/api/client";

type ResetValues = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token: DATA_MODE === "mock" ? "POS-2026" : "" },
  });

  const onSubmit = () => {
    if (DATA_MODE === "api") {
      toast.error("Self-service token password reset is disabled in production mode. Ask a Super Admin to update your password in User Management.");
      return;
    }
    toast.success("Password updated (mock mode). You can now sign in.");
    router.push("/login");
  };

  return (
    <div className="w-full max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Reset Password</CardTitle>
          <CardDescription>Set a new password for your store account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="token" requiredMark>
                Reset Code
              </Label>
              <Input id="token" {...register("token")} />
              {errors.token && <p className="text-sm font-medium text-destructive">{errors.token.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="newPassword" requiredMark>
                New Password
              </Label>
              <Input id="newPassword" type="password" {...register("newPassword")} />
              {errors.newPassword && (
                <p className="text-sm font-medium text-destructive">{errors.newPassword.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword" requiredMark>
                Confirm New Password
              </Label>
              <Input id="confirmPassword" type="password" {...register("confirmPassword")} />
              {errors.confirmPassword && (
                <p className="text-sm font-medium text-destructive">{errors.confirmPassword.message}</p>
              )}
            </div>

            <Button type="submit" size="lg" className="w-full">
              Update Password
            </Button>
          </form>
          <div className="mt-5 text-center">
            <Link href="/login" className="text-sm font-medium text-primary hover:underline">
              Return to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
