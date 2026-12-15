"use client";

import { useMemo, useState } from "react";
import {
  Loader2, Pencil, Plus, RotateCcwKey, Search, UserCheck, UserX,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import {
  useBranches, useRoles, useUserAccessMutations, useUserMutations, useUsers,
} from "@/modules/auth/hooks";
import type { User } from "@/modules/auth/types";

const ALL = "ALL";

export function AccessUsersTab() {
  const { data: usersPage, loading, refetch } = useUsers();
  const { data: branches } = useBranches();
  const { data: rolesPage } = useRoles();
  const { createUser, updateUser, loading: mutating } = useUserMutations();
  const { resetPassword, toggleStatus, loading: acting } = useUserAccessMutations();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [tempPassword, setTempPassword] = useState<{ name: string; password: string } | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    username: "",
    phone: "",
    password: "",
    role_id: "",
    branch_scope: ALL,
    status: "active",
    is_super_admin: false,
  });

  const users = useMemo(() => usersPage?.data ?? [], [usersPage]);
  const roles = useMemo(() => rolesPage?.data ?? [], [rolesPage]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (q && ![u.name, u.email, u.username].some((v) => (v ?? "").toLowerCase().includes(q))) {
        return false;
      }
      if (roleFilter && !(u.roles ?? []).some((r) => r.id === roleFilter)) return false;
      if (branchFilter) {
        const scope = u.branch_scope || ALL;
        if (branchFilter === ALL ? scope !== ALL : scope !== branchFilter) return false;
      }
      if (statusFilter && u.status !== statusFilter) return false;
      return true;
    });
  }, [users, search, roleFilter, branchFilter, statusFilter]);

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.status === "active").length,
    suspended: users.filter((u) => u.status !== "active").length,
    scoped: users.filter((u) => (u.branch_scope || ALL) !== ALL).length,
  }), [users]);

  const branchLabel = (u: User) =>
    (u.branch_scope || ALL) === ALL
      ? "All Branches (Distribution / HQ)"
      : u.branch_scope_name ?? u.branch?.name ?? "—";

  const roleLabel = (u: User) =>
    (u.roles ?? []).map((r) => r.display_name || r.name).join(", ") ||
    (u.is_super_admin ? "Super Admin" : "—");

  const openCreate = () => {
    setEditingUser(null);
    setForm({ name: "", email: "", username: "", phone: "", password: "", role_id: "", branch_scope: ALL, status: "active", is_super_admin: false });
    setDialogOpen(true);
  };

  const openEdit = (u: User) => {
    setEditingUser(u);
    setForm({
      name: u.name,
      email: u.email ?? "",
      username: u.username ?? "",
      phone: u.phone ?? "",
      password: "",
      role_id: u.roles?.[0]?.id ?? "",
      branch_scope: u.branch_scope || ALL,
      status: u.status,
      is_super_admin: u.is_super_admin,
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isSuperRole = roles.find((r) => r.id === form.role_id)?.name === "Distribution / Super Admin";
    const payload: any = {
      name: form.name,
      email: form.email || null,
      username: form.username || null,
      phone: form.phone || null,
      branch_scope: form.branch_scope,
      is_super_admin: form.is_super_admin || isSuperRole,
      status: form.status,
      role_ids: form.role_id ? [form.role_id] : [],
    };
    if (form.branch_scope !== ALL) payload.branch_id = form.branch_scope;
    if (form.password) payload.password = form.password;

    const saved = editingUser
      ? await updateUser(editingUser.id, payload)
      : await createUser({ ...payload, password: form.password });
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const handleResetPassword = async (u: User) => {
    const res = await resetPassword(u.id);
    if (res?.temporary_password) {
      setTempPassword({ name: u.name, password: res.temporary_password });
    }
  };

  const handleToggleStatus = async (u: User) => {
    const res = await toggleStatus(u.id);
    if (res) {
      toast.success(`${u.name} is now ${res.status}`);
      await refetch();
    }
  };

  return (
    <div className="space-y-4">
      <KpiGrid columns={4}>
        <KpiCard label="Total Users" value={stats.total} />
        <KpiCard label="Active" value={stats.active} tone="emerald" />
        <KpiCard label="Suspended" value={stats.suspended} tone="rose" />
        <KpiCard label="Branch-Scoped" value={stats.scoped} tone="blue" />
      </KpiGrid>

      <FilterBar>
        <FilterField label="Search">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email, username…"
              className="pl-9"
            />
          </div>
        </FilterField>
        <FilterField label="Role">
          <SearchableSelect
            value={roleFilter}
            onChange={setRoleFilter}
            options={[
              { value: "", label: "All roles" },
              ...roles.map((r) => ({ value: r.id, label: r.display_name || r.name })),
            ]}
          />
        </FilterField>
        <FilterField label="Assigned Branch">
          <SearchableSelect
            value={branchFilter}
            onChange={setBranchFilter}
            options={[
              { value: "", label: "All" },
              { value: ALL, label: "All Branches (Distribution / HQ)" },
              ...(branches ?? []).map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        </FilterField>
        <FilterField label="Status">
          <SearchableSelect
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "", label: "All" },
              { value: "active", label: "Active" },
              { value: "suspended", label: "Suspended" },
            ]}
          />
        </FilterField>
        <div className="flex justify-end">
          <Button onClick={openCreate}>
            <Plus className="mr-1.5 h-4 w-4" /> New User
          </Button>
        </div>
      </FilterBar>

      <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800/80 dark:bg-slate-900/50">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email / Username</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Assigned Branch</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last Login</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No users found
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      {u.name}
                      {u.is_super_admin ? (
                        <Badge variant="secondary" className="text-[10px]">ADMIN</Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">{u.email || "—"}</div>
                    <div className="text-xs text-muted-foreground">{u.username || ""}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{roleLabel(u)}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{branchLabel(u)}</TableCell>
                  <TableCell>
                    <Badge
                      variant={u.status === "active" ? "default" : "destructive"}
                      className="capitalize"
                    >
                      {u.status === "active" ? "Active" : "Suspended"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(u)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost" size="icon" title="Reset password"
                        disabled={acting}
                        onClick={() => handleResetPassword(u)}
                      >
                        <RotateCcwKey className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost" size="icon"
                        title={u.status === "active" ? "Suspend" : "Activate"}
                        disabled={acting}
                        onClick={() => handleToggleStatus(u)}
                      >
                        {u.status === "active"
                          ? <UserX className="h-4 w-4 text-rose-500" />
                          : <UserCheck className="h-4 w-4 text-emerald-500" />}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit User" : "New User"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="mb-1 block text-sm font-medium">Name</label>
                <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Username</label>
                <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Email</label>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Phone</label>
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">
                  {editingUser ? "New Password (blank = keep)" : "Password"}
                </label>
                <PasswordInput
                  required={!editingUser}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Role</label>
                <SearchableSelect
                  value={form.role_id}
                  onChange={(v) => setForm({ ...form, role_id: v })}
                  options={[
                    { value: "", label: "No role" },
                    ...roles.map((r) => ({ value: r.id, label: r.display_name || r.name })),
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Assigned Branch</label>
                <SearchableSelect
                  value={form.branch_scope}
                  onChange={(v) => setForm({ ...form, branch_scope: v || ALL })}
                  options={[
                    { value: ALL, label: "All Branches (Distribution / HQ)" },
                    ...(branches ?? []).map((b) => ({ value: b.id, label: b.name })),
                  ]}
                />
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <input
                  id="is-super-admin"
                  type="checkbox"
                  className="h-4 w-4 rounded border-input"
                  checked={form.is_super_admin}
                  onChange={(e) => setForm({ ...form, is_super_admin: e.target.checked })}
                />
                <label htmlFor="is-super-admin" className="text-sm">
                  Super Admin (full access, bypasses all permission &amp; branch checks)
                </label>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutating}>
                {mutating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {editingUser ? "Save" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!tempPassword} onOpenChange={() => setTempPassword(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Temporary Password</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Share this temporary password with <b>{tempPassword?.name}</b>. Their previous sessions
            were signed out — they should change it after logging in.
          </p>
          <div className="rounded-lg border bg-muted/50 p-3 text-center font-mono text-lg tracking-wider">
            {tempPassword?.password}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                if (tempPassword) navigator.clipboard?.writeText(tempPassword.password);
              }}
            >
              Copy
            </Button>
            <Button onClick={() => setTempPassword(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
