"use client";

import * as React from "react";
import { ShieldAlert } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePosStore } from "@/store/usePosStore";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: "primary" | "danger";
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  variant = "primary",
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            size="sm"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-relaxed text-muted-foreground">{description}</p>
    </Modal>
  );
}

interface ManagerAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthorized: (authorizerName: string, reason: string) => void;
  title: string;
  description: string;
  requireReason?: boolean;
}

export function ManagerAuthModal({
  open,
  onClose,
  onAuthorized,
  title,
  description,
  requireReason = true,
}: ManagerAuthModalProps) {
  const verifyManagerPin = usePosStore((s) => s.verifyManagerPin);
  const currentUser = usePosStore((s) => s.getCurrentUser());
  const [pin, setPin] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const isAlreadyAdminOrManager =
    currentUser?.roleId === "SUPER_ADMIN" || currentUser?.roleId === "STORE_MANAGER";

  React.useEffect(() => {
    if (open) {
      setPin("");
      setReason("");
      setError("");
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requireReason && reason.trim().length < 3) {
      setError("Please enter a valid authorization reason");
      return;
    }

    if (isAlreadyAdminOrManager && !pin) {
      onAuthorized(currentUser!.name, reason.trim() || "Authorized by active manager");
      onClose();
      return;
    }

    if (DATA_MODE === "api") {
      if (!pin.trim()) {
        setError("Enter Supervisor PIN or sign in as a Store Manager / Super Admin.");
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiRegistry.auth.verifyPin(pin.trim());
        onAuthorized(res.authorizer.name, reason.trim() || "PIN Authorized");
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Invalid authorization PIN");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const authorizer = verifyManagerPin(pin);
    if (!authorizer) {
      setError("Invalid Manager / Owner authorization PIN (Demo PINs: 1234 or 5678)");
      return;
    }
    onAuthorized(authorizer.name, reason.trim() || "PIN Authorized");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Supervisor Authorization Required</p>
            <p className="mt-0.5">{description}</p>
          </div>
        </div>

        {requireReason && (
          <div className="space-y-1.5">
            <Label requiredMark>Reason / Remarks</Label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter reason for audit trail..."
              autoFocus
            />
          </div>
        )}

        {!isAlreadyAdminOrManager && (
          <div className="space-y-1.5">
            <Label requiredMark>Owner / Manager Authorization PIN</Label>
            <Input
              type="password"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder={DATA_MODE === "api" ? "Enter configured supervisor PIN" : "Enter PIN (Owner: 1234, Manager: 5678)"}
            />
          </div>
        )}

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? "Verifying..." : "Authorize & Proceed"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
