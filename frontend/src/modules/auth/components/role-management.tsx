"use client";

import { useState } from "react";
import { useRoles, useRoleMutations, usePermissions } from "@/modules/auth/hooks";
import type { Role } from "@/modules/auth/types";
import { PermissionTree } from "./permission-tree";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { Loader2, Plus, Pencil, Trash2, Lock } from "lucide-react";

export function RoleManagement() {
  const { data: rolesPage, loading, refetch } = useRoles();
  const { data: permissionsByModule } = usePermissions();
  const { createRole, updateRole, deleteRole, assignPermissions, loading: mutating } = useRoleMutations();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [permDialogOpen, setPermDialogOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);
  const [form, setForm] = useState({ name: "", display_name: "", description: "" });
  const [selectedPermIds, setSelectedPermIds] = useState<string[]>([]);

  const roles = rolesPage?.data ?? [];

  const openCreate = () => {
    setEditingRole(null);
    setForm({ name: "", display_name: "", description: "" });
    setDialogOpen(true);
  };

  const openEdit = (role: Role) => {
    setEditingRole(role);
    setForm({ name: role.name, display_name: role.display_name ?? "", description: role.description ?? "" });
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = { ...form, display_name: form.display_name || null, description: form.description || null };
    if (editingRole) {
      const result = await updateRole(editingRole.id, data);
      if (result) { refetch(); setDialogOpen(false); }
    } else {
      const result = await createRole(data);
      if (result) { refetch(); setDialogOpen(false); }
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const result = await deleteRole(deleteTarget.id);
    if (result) {
      setDeleteTarget(null);
      refetch();
    }
  };

  const openPermissions = (role: Role) => {
    setSelectedRole(role);
    setSelectedPermIds(role.permissions?.map((p) => p.id) ?? []);
    setPermDialogOpen(true);
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    const result = await assignPermissions(selectedRole.id, selectedPermIds);
    if (result) { refetch(); setPermDialogOpen(false); }
  };

  const togglePerm = (permId: string) => {
    setSelectedPermIds((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
    );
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
        <h2 className="text-xl font-bold">Roles ({rolesPage?.total ?? 0})</h2>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" /> Add Role
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Permissions</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      {role.display_name ?? role.name}
                      {role.is_system && <Lock className="h-3 w-3 text-muted-foreground" />}
                    </div>
                  </TableCell>
                  <TableCell>{role.description ?? "—"}</TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" onClick={() => openPermissions(role)}>
                      {role.permissions?.length ?? 0} permissions
                    </Button>
                  </TableCell>
                  <TableCell>
                    <Badge variant={role.is_system ? "secondary" : "outline"}>
                      {role.is_system ? "System" : "Custom"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(role)} disabled={role.is_system}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(role)} disabled={role.is_system}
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

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRole ? "Edit Role" : "Add Role"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rname">Name *</Label>
              <Input id="rname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dname">Display Name</Label>
              <Input id="dname" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="desc">Description</Label>
              <Input id="desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={mutating}>
                {mutating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {editingRole ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Permissions Dialog */}
      <Dialog open={permDialogOpen} onOpenChange={setPermDialogOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Permissions — {selectedRole?.display_name ?? selectedRole?.name}</DialogTitle>
          </DialogHeader>
          <PermissionTree
            modules={permissionsByModule ?? undefined}
            selectedIds={selectedPermIds}
            onToggle={togglePerm}
            onToggleSection={(permIds, allChecked) => {
              if (allChecked) {
                setSelectedPermIds((prev) => prev.filter((id) => !permIds.includes(id)));
              } else {
                setSelectedPermIds((prev) => [...new Set([...prev, ...permIds])]);
              }
            }}
            onToggleModule={(permIds, allChecked) => {
              if (allChecked) {
                setSelectedPermIds((prev) => prev.filter((id) => !permIds.includes(id)));
              } else {
                setSelectedPermIds((prev) => [...new Set([...prev, ...permIds])]);
              }
            }}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPermDialogOpen(false)}>Cancel</Button>
            <Button type="button" onClick={handleSavePermissions} disabled={mutating}>
              {mutating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save Permissions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        label={deleteTarget?.display_name || deleteTarget?.name}
        busy={mutating}
        onConfirm={handleDelete}
      />
    </div>
  );
}
