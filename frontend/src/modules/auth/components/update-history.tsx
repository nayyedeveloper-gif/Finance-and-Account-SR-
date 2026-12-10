"use client";

import { useState } from "react";
import { useModuleUpdateHistories, useModuleUpdateHistoryMutations, useModules } from "@/modules/auth/hooks";
import { useAuthStore } from "@/lib/auth-store";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TruncatedText } from "@/components/ui/truncated-text";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,

} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus, Pencil, Trash2, History } from "lucide-react";
import { localYmd, formatDateTime } from "@/lib/format";
import type { ModuleUpdateHistory } from "@/modules/auth/types";

interface FormState {
  module_id: string;
  version: string;
  title: string;
  update_notes: string;
}

const emptyForm: FormState = { module_id: "", version: "", title: "", update_notes: "" };

export function UpdateHistory() {
  const { user } = useAuthStore();
  const isSuperAdmin = user?.is_super_admin ?? false;
  const [filterModuleId, setFilterModuleId] = useState<string>("all");
  const { data: modules } = useModules();
  const { data: histories, loading, refetch } = useModuleUpdateHistories(
    filterModuleId !== "all" ? filterModuleId : undefined
  );
  const { createHistory, updateHistory, deleteHistory, loading: mutating } = useModuleUpdateHistoryMutations();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ModuleUpdateHistory | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, version: localYmd() });
    setDialogOpen(true);
  };

  const openEdit = (h: ModuleUpdateHistory) => {
    setEditing(h);
    setForm({
      module_id: h.module_id,
      version: h.version,
      title: h.title,
      update_notes: h.update_notes ?? "",
    });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!form.module_id || !form.version || !form.title) return;
    if (editing) {
      const result = await updateHistory(editing.id, {
        module_id: form.module_id,
        version: form.version,
        title: form.title,
        update_notes: form.update_notes || null,
      });
      if (result) {
        setDialogOpen(false);
        refetch();
      }
    } else {
      const result = await createHistory({
        module_id: form.module_id,
        version: form.version,
        title: form.title,
        update_notes: form.update_notes || undefined,
      });
      if (result) {
        setDialogOpen(false);
        refetch();
      }
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const result = await deleteHistory(deleteId);
    if (result) {
      setDeleteId(null);
      refetch();
    }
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
        <h2 className="text-xl font-bold flex items-center gap-2">
          <History className="h-5 w-5" />
          Module Update History ({histories?.length ?? 0})
        </h2>
        {isSuperAdmin && (
          <Button onClick={openCreate} disabled={mutating}>
            <Plus className="mr-2 h-4 w-4" />
            Add Update Record
          </Button>
        )}
      </div>

      {/* Filter by module */}
      <div className="flex items-center gap-2">
        <Label className="text-sm font-medium">Filter by module:</Label>
        <Select value={filterModuleId} onValueChange={setFilterModuleId}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="All modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            {modules?.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.display_name || m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Module</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead>Updated By</TableHead>
                <TableHead>Date</TableHead>
                {isSuperAdmin && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {histories?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={isSuperAdmin ? 7 : 6} className="text-center text-muted-foreground py-8">
                    No update history records yet.
                  </TableCell>
                </TableRow>
              )}
              {histories?.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="font-medium">
                    {h.module?.display_name || h.module?.name || "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{h.version}</Badge>
                  </TableCell>
                  <TableCell className="font-medium">{h.title}</TableCell>
                  <TableCell className="max-w-xs text-muted-foreground">
                    <TruncatedText>{h.update_notes || "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{h.updater?.name || "—"}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{formatDateTime(h.created_at)}</TableCell>
                  {isSuperAdmin && (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" onClick={() => openEdit(h)} disabled={mutating}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => setDeleteId(h.id)} disabled={mutating}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Update Record" : "Add Update Record"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Module</Label>
              <Select
                value={form.module_id}
                onValueChange={(v) => setForm({ ...form, module_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a module" />
                </SelectTrigger>
                <SelectContent>
                  {modules?.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.display_name || m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Version (date)</Label>
              <Input
                type="date"
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Title</Label>
              <Input
                value={form.title}
                placeholder="e.g. Added cash issue tracking"
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Update Notes</Label>
              <Textarea
                value={form.update_notes}
                placeholder="Detailed description of changes..."
                rows={4}
                onChange={(e) => setForm({ ...form, update_notes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={mutating || !form.module_id || !form.version || !form.title}>
              {mutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Update Record</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete this update history record? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={mutating}>
              {mutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
