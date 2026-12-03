"use client";

import { useState } from "react";
import { useUsers, useUserMutations, useBranches, useRoles, usePermissions } from "@/modules/auth/hooks";
import type { User } from "@/modules/auth/types";
import { PermissionTree } from "./permission-tree";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { Loader2, Plus, Pencil, Trash2, Shield } from "lucide-react";

export function UserManagement() {
  const { data: usersPage, loading, refetch } = useUsers();
  const { data: branches } = useBranches();
  const { data: rolesPage } = useRoles();
  const { data: permissionsTree } = usePermissions();
  const { createUser, updateUser, deleteUser, loading: mutating } = useUserMutations();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    username: "",
    phone: "",
    password: "",
    branch_id: "",
    is_super_admin: false,
    status: "active",
    role_ids: [] as string[],
    permission_ids: [] as string[],
    module_ids: [] as string[],
    section_ids: [] as string[],
  });

  const users = usersPage?.data ?? [];
  const roles = rolesPage?.data ?? [];

  const openCreate = () => {
    setEditingUser(null);
    setForm({ name: "", email: "", username: "", phone: "", password: "", branch_id: branches?.[0]?.id ?? "", is_super_admin: false, status: "active", role_ids: [], permission_ids: [], module_ids: [], section_ids: [] });
    setDialogOpen(true);
  };

  const openEdit = (user: User) => {
    setEditingUser(user);
    setForm({
      name: user.name,
      email: user.email ?? "",
      username: user.username ?? "",
      phone: user.phone ?? "",
      password: "",
      branch_id: user.branch_id,
      is_super_admin: user.is_super_admin,
      status: user.status,
      role_ids: user.roles?.map((r) => r.id) ?? [],
      permission_ids: user.direct_permissions?.map((p) => p.id) ?? [],
      module_ids: user.direct_modules?.map((m) => m.id) ?? [],
      section_ids: user.direct_sections?.map((s) => s.id) ?? [],
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data: any = {
      name: form.name,
      email: form.email || null,
      username: form.username || null,
      phone: form.phone || null,
      branch_id: form.branch_id,
      is_super_admin: form.is_super_admin,
      status: form.status,
      role_ids: form.role_ids,
      permission_ids: form.permission_ids,
      module_ids: form.module_ids,
      section_ids: form.section_ids,
    };
    if (form.password) data.password = form.password;

    if (editingUser) {
      const result = await updateUser(editingUser.id, data);
      if (result) { refetch(); setDialogOpen(false); }
    } else {
      if (!form.password) return;
      const result = await createUser(data);
      if (result) { refetch(); setDialogOpen(false); }
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const result = await deleteUser(deleteTarget.id);
    if (result) {
      setDeleteTarget(null);
      refetch();
    }
  };

  const toggleRole = (roleId: string) => {
    setForm((prev) => ({
      ...prev,
      role_ids: prev.role_ids.includes(roleId)
        ? prev.role_ids.filter((r) => r !== roleId)
        : [...prev.role_ids, roleId],
    }));
  };

  // Collect permission IDs inherited from selected roles
  const inheritedPermIds = (() => {
    const ids: string[] = [];
    for (const role of roles) {
      if (form.role_ids.includes(role.id) && role.permissions) {
        ids.push(...role.permissions.map((p) => p.id));
      }
    }
    return ids;
  })();

  // Filter the permissions tree to only modules selected in the Modules tab
  const selectedModuleTree = (() => {
    if (form.module_ids.length === 0) return [];
    return (permissionsTree ?? []).filter((mod) => form.module_ids.includes(mod.id));
  })();

  const toggleModule = (modId: string) => {
    setForm((prev) => ({
      ...prev,
      module_ids: prev.module_ids.includes(modId)
        ? prev.module_ids.filter((m) => m !== modId)
        : [...prev.module_ids, modId],
    }));
  };

  const toggleSection = (secId: string) => {
    setForm((prev) => ({
      ...prev,
      section_ids: prev.section_ids.includes(secId)
        ? prev.section_ids.filter((s) => s !== secId)
        : [...prev.section_ids, secId],
    }));
  };

  const togglePerm = (permId: string) => {
    setForm((prev) => ({
      ...prev,
      permission_ids: prev.permission_ids.includes(permId)
        ? prev.permission_ids.filter((p) => p !== permId)
        : [...prev.permission_ids, permId],
    }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Users ({usersPage?.total ?? 0})</h2>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" /> Add User
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      {user.name}
                      {user.is_super_admin && (
                        <Shield className="h-3 w-3 text-primary" />
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{user.email ?? "—"}</TableCell>
                  <TableCell>{user.branch?.name ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex gap-1 flex-wrap">
                      {user.roles?.map((role) => (
                        <Badge key={role.id} variant="secondary" className="text-xs">
                          {role.display_name ?? role.name}
                        </Badge>
                      )) ?? "—"}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={user.status === "active" ? "default" : "destructive"}
                      className={user.status === "active" ? "bg-green-600" : ""}>
                      {user.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(user)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(user)}
                      className="text-red-600 hover:text-red-700">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto top-15 sm:top-15 -translate-y-0">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit User" : "Add User"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name *</Label>
              <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="username">Username</Label>
                <Input id="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch">Branch *</Label>
                <SearchableSelect
                  id="branch"
                  value={form.branch_id}
                  onChange={(v) => setForm({ ...form, branch_id: v })}
                  options={(branches ?? []).map((b) => ({ value: b.id, label: b.name }))}
                  placeholder="Select branch…"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password {editingUser ? "(leave blank to keep)" : "*"}</Label>
              <PasswordInput id="password" autoComplete="new-password" value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required={!editingUser} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="status">Status</Label>
                <SearchableSelect
                  id="status"
                  value={form.status}
                  onChange={(v) => setForm({ ...form, status: v })}
                  options={[
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" },
                    { value: "suspended", label: "Suspended" },
                  ]}
                />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.is_super_admin}
                    onChange={(e) => setForm({ ...form, is_super_admin: e.target.checked })} />
                  Super Admin
                </label>
              </div>
            </div>
            <Tabs defaultValue="roles">
              <TabsList>
                <TabsTrigger value="roles">Roles</TabsTrigger>
                <TabsTrigger value="modules">Modules</TabsTrigger>
                <TabsTrigger value="sections">Sections</TabsTrigger>
                <TabsTrigger value="permissions">Permissions</TabsTrigger>
              </TabsList>
              <TabsContent value="roles" className="mt-4">
                <div className="space-y-2">
                  <Label>Assign Roles</Label>
                  <div className="flex flex-wrap gap-2">
                    {roles.map((role) => (
                      <label key={role.id} className="flex items-center gap-1.5 text-sm border rounded-md px-3 py-1.5 cursor-pointer hover:bg-accent">
                        <input type="checkbox" checked={form.role_ids.includes(role.id)} onChange={() => toggleRole(role.id)} />
                        {role.display_name ?? role.name}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Role permissions are inherited. Modules, sections, and direct permissions below can add or override.</p>
                </div>
              </TabsContent>
              <TabsContent value="modules" className="mt-4">
                <div className="space-y-2">
                  <Label>Direct Module Access</Label>
                  <p className="text-xs text-muted-foreground">Grant access to specific modules directly to this user, independent of roles.</p>
                  <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
                    {permissionsTree?.map((mod) => (
                      <label key={mod.id} className={`flex items-center gap-2 text-sm border rounded-md px-3 py-2 cursor-pointer hover:bg-accent ${mod.is_enabled ? "" : "opacity-50"}`}>
                        <input type="checkbox" checked={form.module_ids.includes(mod.id)} onChange={() => toggleModule(mod.id)} className="h-4 w-4" />
                        <span className="font-medium">{mod.display_name}</span>
                        {!mod.is_enabled && <span className="text-xs text-muted-foreground">(disabled)</span>}
                        <span className="text-xs text-muted-foreground ml-auto">{mod.sections.length} sections</span>
                      </label>
                    ))}
                  </div>
                </div>
              </TabsContent>
              <TabsContent value="sections" className="mt-4">
                <div className="space-y-2">
                  <Label>Direct Section Access</Label>
                  <p className="text-xs text-muted-foreground">Grant access to specific sections within modules directly to this user.</p>
                  {form.module_ids.length === 0 ? (
                    <p className="text-xs text-amber-600">Select at least one module first to see its sections.</p>
                  ) : (
                    <div className="space-y-3 max-h-[300px] overflow-y-auto">
                      {selectedModuleTree.filter((mod) => mod.sections.some((sec) => sec.is_assignable !== false)).map((mod) => (
                        <div key={mod.id} className="space-y-1">
                          <div className="text-xs font-medium text-muted-foreground">{mod.display_name}</div>
                          <div className="flex flex-wrap gap-2 ml-2">
                            {mod.sections.filter((sec) => sec.is_assignable !== false).map((sec) => (
                              <label key={sec.id} className="flex items-center gap-1.5 text-xs border rounded-md px-2.5 py-1.5 cursor-pointer hover:bg-accent">
                                <input type="checkbox" checked={form.section_ids.includes(sec.id)} onChange={() => toggleSection(sec.id)} className="h-3 w-3" />
                                {sec.display_name}
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>
              <TabsContent value="permissions" className="mt-4">
                <div className="space-y-2">
                  <Label>Direct Permissions (per user)</Label>
                  <p className="text-xs text-muted-foreground">Grant specific module → section → action permissions directly to this user, independent of roles.</p>
                  {form.module_ids.length === 0 ? (
                    <p className="text-xs text-amber-600">Select at least one module first to see its permissions.</p>
                  ) : (
                    <PermissionTree
                      modules={selectedModuleTree}
                      selectedIds={form.permission_ids}
                      inheritedIds={inheritedPermIds}
                      onToggle={togglePerm}
                      onToggleSection={(permIds, allChecked) => {
                        if (allChecked) {
                          setForm((prev) => ({ ...prev, permission_ids: prev.permission_ids.filter((id) => !permIds.includes(id)) }));
                        } else {
                          setForm((prev) => ({ ...prev, permission_ids: [...new Set([...prev.permission_ids, ...permIds])] }));
                        }
                      }}
                      onToggleModule={(permIds, allChecked) => {
                        if (allChecked) {
                          setForm((prev) => ({ ...prev, permission_ids: prev.permission_ids.filter((id) => !permIds.includes(id)) }));
                        } else {
                          setForm((prev) => ({ ...prev, permission_ids: [...new Set([...prev.permission_ids, ...permIds])] }));
                        }
                      }}
                    />
                  )}
                </div>
              </TabsContent>
            </Tabs>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={mutating}>
                {mutating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {editingUser ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        label={deleteTarget?.name || deleteTarget?.username || deleteTarget?.email}
        busy={mutating}
        onConfirm={handleDelete}
      />
    </div>
  );
}
