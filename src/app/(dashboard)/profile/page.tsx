"use client";

import * as React from "react";
import { toast } from "sonner";
import { Shield, UserCheck } from "lucide-react";
import { usePosStore } from "@/store/usePosStore";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/utils/format";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

export default function ProfilePage() {
  const currentUser = usePosStore((s) => s.getCurrentUser());
  const roles = usePosStore((s) => s.roles);
  const sessionStartedAt = usePosStore((s) => s.sessionStartedAt);
  const updateProfile = usePosStore((s) => s.updateProfile);

  const [name, setName] = React.useState(currentUser?.name || "");
  const [mobile, setMobile] = React.useState(currentUser?.mobile || "");

  React.useEffect(() => {
    if (currentUser) {
      setName(currentUser.name);
      setMobile(currentUser.mobile);
    }
  }, [currentUser]);

  if (!currentUser) return null;
  const role = roles[currentUser.roleId];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Name must be at least 2 characters");
      return;
    }
    if (!/^[0-9]{10}$/.test(mobile.trim())) {
      toast.error("Mobile must be 10 digits");
      return;
    }
    if (DATA_MODE === "api") {
      try {
        const updated = await apiRegistry.auth.updateProfile({
          name: name.trim(),
          mobile: mobile.trim(),
        });
        usePosStore.getState().setAuthenticatedUser(updated);
        toast.success("Profile updated");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to update profile");
      }
      return;
    }
    const res = updateProfile({ name: name.trim(), mobile: mobile.trim() });
    if (res.ok) toast.success("Profile updated");
    else toast.error(res.error);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Profile & Session"
        description="Manage your account details and review assigned role permissions."
        breadcrumbs={[{ label: "Profile" }]}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Profile Details</CardTitle>
            <CardDescription>Active staff member information</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-5">
              <div className="flex items-center gap-3 rounded-md bg-muted/50 p-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
                  {currentUser.avatarInitials}
                </div>
                <div>
                  <p className="text-base font-semibold">{currentUser.name}</p>
                  <p className="text-sm text-muted-foreground">{currentUser.email}</p>
                </div>
              </div>

              <div className="space-y-2">
                <Label requiredMark>Full Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>

              <div className="space-y-2">
                <Label requiredMark>Mobile Number</Label>
                <Input value={mobile} onChange={(e) => setMobile(e.target.value)} maxLength={10} />
              </div>

              <div className="rounded-md border border-border p-3.5 text-[15px] space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Role</span>
                  <Badge>{role?.name}</Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Session Started</span>
                  <span className="text-sm">{formatDateTime(sessionStartedAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">User ID</span>
                  <span className="font-mono text-sm">{currentUser.id}</span>
                </div>
              </div>

              <Button type="submit" className="w-full">
                <UserCheck className="h-4 w-4" />
                Save Changes
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Assigned Role Permissions ({role?.permissions.length || 0})
            </CardTitle>
            <CardDescription>{role?.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {role?.permissions.map((perm) => (
                <Badge key={perm} variant="secondary" className="font-mono text-sm">
                  {perm}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
