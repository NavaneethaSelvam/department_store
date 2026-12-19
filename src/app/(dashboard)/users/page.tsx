"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Edit, Plus, Shield, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { usePosStore } from "@/store/usePosStore";
import { PermissionKey, RoleId, User } from "@/types";
import { ALL_PERMISSIONS } from "@/constants";
import { userSchema } from "@/schemas";
import { PageHeader } from "@/components/shared/PageHeader";
import { PermissionGuard } from "@/components/shared/PermissionGuard";
import { DataTable } from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { TabsBar } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/utils/format";
import { apiRegistry } from "@/services/api/endpoints";
import { DATA_MODE } from "@/services/api/client";

type UserFormValues = z.infer<typeof userSchema>;

export default function UsersPage() {
  const users = usePosStore((s) => s.users);
  const roles = usePosStore((s) => s.roles);
  const saveUser = usePosStore((s) => s.saveUser);
  const toggleUserStatus = usePosStore((s) => s.toggleUserStatus);
  const updateRolePermissions = usePosStore((s) => s.updateRolePermissions);

  const [tab, setTab] = React.useState("users");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<User | null>(null);
  const [selectedRole, setSelectedRole] = React.useState<RoleId>("STORE_MANAGER");
  const [passwordInput, setPasswordInput] = React.useState("");
  const assignedRoleIds = React.useMemo(
    () =>
      (Object.keys(roles) as RoleId[]).filter((roleId) =>
        users.some((user) => user.roleId === roleId)
      ),
    [roles, users]
  );

  React.useEffect(() => {
    if (assignedRoleIds.length > 0 && !assignedRoleIds.includes(selectedRole)) {
      setSelectedRole(assignedRoleIds[0]);
    }
  }, [assignedRoleIds, selectedRole]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      name: "",
      email: "",
      mobile: "",
      roleId: "CASHIER",
      status: "ACTIVE",
      pinCode: "",
    },
  });

  const openNewUser = () => {
    setEditingUser(null);
    setPasswordInput("");
    reset({
      name: "",
      email: "",
      mobile: "",
      roleId: "CASHIER",
      status: "ACTIVE",
      pinCode: "",
    });
    setModalOpen(true);
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setPasswordInput("");
    reset({
      name: u.name,
      email: u.email,
      mobile: u.mobile,
      roleId: u.roleId,
      status: u.status,
      pinCode: u.pinCode || "",
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: UserFormValues) => {
    if (DATA_MODE === "api") {
      if (!editingUser && passwordInput.trim().length < 6) {
        toast.error("Password must be at least 6 characters for new users");
        return;
      }
      if (editingUser && passwordInput.trim() && passwordInput.trim().length < 6) {
        toast.error("New password must be at least 6 characters");
        return;
      }
      try {
        const saved = editingUser
          ? await apiRegistry.users.update(editingUser.id, {
              name: values.name,
              email: values.email,
              mobile: values.mobile,
              roleId: values.roleId,
              status: values.status,
              pinCode: values.pinCode?.trim() ? values.pinCode.trim() : null,
              ...(passwordInput.trim() ? { password: passwordInput.trim() } : {}),
            })
          : await apiRegistry.users.create({
              name: values.name,
              email: values.email,
              mobile: values.mobile,
              roleId: values.roleId,
              status: values.status,
              password: passwordInput.trim(),
              pinCode: values.pinCode?.trim() || undefined,
            });
        usePosStore.setState((state) => ({
          users: editingUser
            ? state.users.map((u) => (u.id === editingUser.id ? saved : u))
            : [...state.users, saved],
        }));
        toast.success(editingUser ? "User updated" : "User created");
        setModalOpen(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to save user");
      }
      return;
    }
    const res = saveUser({
      id: editingUser?.id,
      name: values.name,
      email: values.email,
      mobile: values.mobile,
      roleId: values.roleId,
      status: values.status,
      pinCode: values.pinCode || undefined,
    });
    if (res.ok) {
      toast.success(editingUser ? "User updated" : "User created");
      setModalOpen(false);
    } else {
      toast.error(res.error || "Failed to save user");
    }
  };

  const handleTogglePerm = async (perm: PermissionKey) => {
    const current = roles[selectedRole].permissions;
    const exists = current.includes(perm);
    const next = exists ? current.filter((p) => p !== perm) : [...current, perm];
    if (DATA_MODE === "api") {
      try {
        const updatedRole = await apiRegistry.users.updateRolePermissions(selectedRole, next);
        usePosStore.setState((state) => ({
          roles: {
            ...state.roles,
            [selectedRole]: {
              ...state.roles[selectedRole],
              permissions: updatedRole.permissions as PermissionKey[],
            },
          },
        }));
        toast.success("Role permissions updated");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to update role permissions");
      }
      return;
    }
    updateRolePermissions(selectedRole, next);
    toast.success("Role permissions updated");
  };

  const columns: ColumnDef<User>[] = [
    {
      accessorKey: "name",
      header: "Staff Name",
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
            {row.original.avatarInitials}
          </div>
          <div>
            <p className="font-semibold text-foreground">{row.original.name}</p>
            <p className="text-sm text-muted-foreground">{row.original.email}</p>
          </div>
        </div>
      ),
    },
    {
      accessorKey: "mobile",
      header: "Mobile",
    },
    {
      accessorKey: "roleId",
      header: "Assigned Role",
      cell: ({ row }) => <Badge>{roles[row.original.roleId]?.name}</Badge>,
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge variant={row.original.status === "ACTIVE" ? "success" : "danger"}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      accessorKey: "lastLoginAt",
      header: "Last Login",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {formatDateTime(row.original.lastLoginAt)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => openEditUser(row.original)}>
            <Edit className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            variant={row.original.status === "ACTIVE" ? "ghost" : "outline"}
            size="xs"
            onClick={async () => {
              if (DATA_MODE === "api") {
                try {
                  const nextStatus = row.original.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
                  const saved = await apiRegistry.users.setStatus(row.original.id, nextStatus);
                  usePosStore.setState((state) => ({
                    users: state.users.map((u) => (u.id === row.original.id ? saved : u)),
                  }));
                  toast.success("User status updated");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Unable to update user status");
                }
                return;
              }
              const res = toggleUserStatus(row.original.id);
              if (res.ok) toast.success("User status updated");
              else toast.error(res.error);
            }}
          >
            {row.original.status === "ACTIVE" ? (
              <>
                <UserX className="h-3.5 w-3.5 text-destructive" />
                Deactivate
              </>
            ) : (
              <>
                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                Activate
              </>
            )}
          </Button>
        </div>
      ),
    },
  ];

  const groupedPerms = React.useMemo(() => {
    const map: Record<string, typeof ALL_PERMISSIONS> = {};
    for (const p of ALL_PERMISSIONS) {
      if (!map[p.group]) map[p.group] = [];
      map[p.group].push(p);
    }
    return map;
  }, []);

  return (
    <PermissionGuard permission="users.manage">
      <div className="space-y-5">
        <PageHeader
          title="User & Role Management"
          description="Manage store staff accounts, role assignments, and granular RBAC permissions."
          breadcrumbs={[{ label: "User Management" }]}
          actions={
            <Button onClick={openNewUser}>
              <Plus className="h-4 w-4" />
              Add Staff User
            </Button>
          }
        />

        <TabsBar
          activeTab={tab}
          onChange={setTab}
          tabs={[
            { id: "users", label: "Staff Accounts", badge: users.length },
            { id: "roles", label: "Role & Permission Matrix", icon: <Shield className="h-3.5 w-3.5" /> },
          ]}
        />

        {tab === "users" ? (
          <DataTable
            columns={columns}
            data={users}
            searchPlaceholder="Search staff by name, email, or mobile..."
          />
        ) : assignedRoleIds.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>No staff roles assigned</CardTitle>
              <CardDescription>
                Add a staff account to see its role in the permission matrix.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>Store Roles</CardTitle>
                <CardDescription>Select a role to inspect or configure permissions</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {assignedRoleIds.map((roleKey) => {
                  const r = roles[roleKey];
                  const active = selectedRole === roleKey;
                  const assignedStaff = users.filter((user) => user.roleId === roleKey);
                  return (
                    <button
                      key={roleKey}
                      type="button"
                      onClick={() => setSelectedRole(roleKey)}
                      className={`w-full rounded-md border p-3.5 text-left transition-colors ${
                        active
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-accent"
                      }`}
                    >
                      <p className="text-[15px] font-semibold">{r.name}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {r.permissions.length} permissions enabled
                      </p>
                      <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                        Staff: {assignedStaff.map((user) => user.name).join(", ")}
                      </p>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>{roles[selectedRole].name}</CardTitle>
                <CardDescription>{roles[selectedRole].description}</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {Object.entries(groupedPerms).map(([group, perms]) => (
                  <div key={group} className="rounded-md border border-border p-4">
                    <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      {group}
                    </p>
                    <div className="space-y-2.5">
                      {perms.map((p) => {
                        const checked = roles[selectedRole].permissions.includes(p.key);
                        return (
                          <div key={p.key} className="flex items-center justify-between gap-2 text-[15px]">
                            <span>{p.label}</span>
                            <Switch
                              checked={checked}
                              disabled={selectedRole === "SUPER_ADMIN"}
                              onCheckedChange={() => handleTogglePerm(p.key)}
                              label={p.label}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editingUser ? "Edit Staff User" : "Add New Staff User"}
          description="Assign store role and authorization credentials."
        >
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label requiredMark>Full Name</Label>
                <Input {...register("name")} placeholder="e.g., Suresh Babu" />
                {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
              </div>
              <div className="space-y-2">
                <Label requiredMark>Mobile Number</Label>
                <Input {...register("mobile")} maxLength={10} placeholder="10-digit mobile" />
                {errors.mobile && (
                  <p className="text-sm font-medium text-destructive">{errors.mobile.message}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label requiredMark>Email Address</Label>
              <Input type="email" {...register("email")} placeholder="staff@durozenmart.in" />
              {errors.email && <p className="text-sm font-medium text-destructive">{errors.email.message}</p>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label requiredMark>Role</Label>
                <Select {...register("roleId")}>
                  <option value="SUPER_ADMIN">Super Admin / Owner</option>
                  <option value="STORE_MANAGER">Store Manager</option>
                  <option value="CASHIER">Billing Staff / Cashier</option>
                  <option value="INVENTORY_STAFF">Inventory Staff</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label requiredMark>Status</Label>
                <Select {...register("status")}>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Override PIN (4 digits)</Label>
                <Input {...register("pinCode")} maxLength={4} placeholder="Optional" />
                {errors.pinCode && (
                  <p className="text-sm font-medium text-destructive">{errors.pinCode.message}</p>
                )}
              </div>
            </div>

            {DATA_MODE === "api" && (
              <div className="space-y-2">
                <Label requiredMark={!editingUser}>
                  {editingUser ? "Reset Password (Optional)" : "Login Password"}
                </Label>
                <Input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={editingUser ? "Leave blank to keep existing password" : "Minimum 6 characters"}
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingUser ? "Update User" : "Create User"}</Button>
            </div>
          </form>
        </Modal>
      </div>
    </PermissionGuard>
  );
}
