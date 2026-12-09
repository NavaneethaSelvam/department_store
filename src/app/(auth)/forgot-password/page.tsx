"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { z } from "zod";
import { forgotPasswordSchema } from "@/schemas";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ForgotValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = (values: ForgotValues) => {
    setSentTo(values.email);
  };

  return (
    <div className="w-full max-w-lg space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Forgot Password</CardTitle>
          <CardDescription>
            Enter your registered staff email address to receive a password reset token.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sentTo ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <div className="space-y-1.5">
                <p className="text-lg font-semibold">Reset Instructions Prepared</p>
                <p className="text-sm text-muted-foreground">
                  In production, an email with a secure reset link would be sent to{" "}
                  <strong>{sentTo}</strong>. For frontend verification, proceed to the Reset Password screen using demo code <code>POS-2026</code>.
                </p>
              </div>
              <Link href="/reset-password" className="block">
                <Button size="lg" className="w-full">Continue to Reset Password</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email" requiredMark>
                  Registered Email
                </Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    className="pl-9"
                    placeholder="staff@durozenmart.in"
                    {...register("email")}
                  />
                </div>
                {errors.email && <p className="text-sm font-medium text-destructive">{errors.email.message}</p>}
              </div>
              <Button type="submit" size="lg" className="w-full">
                Send Reset Code
              </Button>
            </form>
          )}
          <div className="mt-5 border-t border-border pt-4 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
