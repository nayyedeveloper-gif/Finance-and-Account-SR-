"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Minus, Save, Shield, Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useAccessMatrix, useRoleMutations, useRoles } from "@/modules/auth/hooks";

const COLUMN_LABELS: Record<string, string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  transfer: "Transfer",
  approve: "Approve",
};

type CellState = "checked" | "partial" | "unchecked";

export function AccessRolesTab() {
  const { data: rolesPage, loading: rolesLoading, refetch } = useRoles();
  const { data: matrix } = useAccessMatrix();
  const { assignPermissions, loading: saving } = useRoleMutations();

  const roles = useMemo(() => rolesPage?.data ?? [], [rolesPage]);
  const [roleId, setRoleId] = useState("");
  // Working set of granted permission names for the selected role.
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState(false);

  const role = roles.find((r) => r.id === roleId);

  useEffect(() => {
    if (!roleId && roles.length > 0) {
      setRoleId(roles[0].id);
    }
  }, [roles, roleId]);

  useEffect(() => {
    setGranted(new Set((role?.permissions ?? []).map((p) => p.name)));
    setDirty(false);
  }, [roleId, role]);

  const toggleCell = (names: { id: string; name: string }[], on: boolean) => {
    setGranted((prev) => {
      const next = new Set(prev);
      for (const p of names) {
        if (on) next.add(p.name);
        else next.delete(p.name);
      }
      return next;
    });
    setDirty(true);
  };

  const cellState = (names: { name: string }[]): CellState => {
    if (names.length === 0) return "unchecked";
    const on = names.filter((n) => granted.has(n.name)).length;
    if (on === 0) return "unchecked";
    return on === names.length ? "checked" : "partial";
  };

  const handleSave = async () => {
    if (!role || !matrix) return;
    const ids = (role.permissions ?? [])
      .filter((p) => granted.has(p.name))
      .map((p) => p.id);
    // Include newly-granted ids that the role doesn't currently hold.
    const current = new Set((role.permissions ?? []).map((p) => p.id));
    for (const mod of matrix.modules) {
      for (const cells of Object.values(mod.actions)) {
        for (const cell of cells) {
          if (granted.has(cell.name) && !current.has(cell.id)) ids.push(cell.id);
        }
      }
    }
    const saved = await assignPermissions(role.id, ids);
    if (saved) {
      toast.success(`Permissions saved for ${role.display_name || role.name}`);
      setDirty(false);
      await refetch();
    }
  };

  return (
    <div className="space-y-4">
      <FilterBar>
        <FilterField label="Role">
          <SearchableSelect
            value={roleId}
            onChange={setRoleId}
            options={roles.map((r) => ({
              value: r.id,
              label: r.display_name || r.name,
            }))}
          />
        </FilterField>
        <div className="flex items-center justify-end gap-3">
          {role ? (
            <Badge variant="secondary" className="gap-1">
              <Users className="h-3 w-3" />
              {role.users_count ?? 0} users
            </Badge>
          ) : null}
          <Button onClick={handleSave} disabled={!dirty || saving || !role}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save Permissions
          </Button>
        </div>
      </FilterBar>

      {role?.description ? (
        <p className="text-sm text-muted-foreground">{role.description}</p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800/80 dark:bg-slate-900/50">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-[220px]">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4" /> Module
                </div>
              </TableHead>
              {(matrix?.columns ?? []).map((col) => (
                <TableHead key={col} className="text-center">
                  {COLUMN_LABELS[col] ?? col}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rolesLoading || !matrix ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : (
              matrix.modules.map((mod) => (
                <TableRow key={mod.key}>
                  <TableCell className="font-medium">{mod.label}</TableCell>
                  {(matrix.columns ?? []).map((col) => {
                    const cells = mod.actions[col] ?? [];
                    if (cells.length === 0) {
                      return (
                        <TableCell key={col} className="text-center text-muted-foreground">
                          —
                        </TableCell>
                      );
                    }
                    const state = cellState(cells);
                    return (
                      <TableCell key={col} className="text-center">
                        <button
                          type="button"
                          disabled={!role}
                          onClick={() => toggleCell(cells, state !== "checked")}
                          className="inline-flex items-center justify-center disabled:opacity-50"
                          title={cells.map((c) => c.name).join(", ")}
                        >
                          {state === "checked" ? (
                            <span className="flex h-5 w-5 items-center justify-center rounded border border-primary bg-primary text-primary-foreground">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : state === "partial" ? (
                            <span className="flex h-5 w-5 items-center justify-center rounded border border-primary bg-primary/30 text-primary">
                              <Minus className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="block h-5 w-5 rounded border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950" />
                          )}
                        </button>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        A partial ( – ) checkbox means only some of the underlying permissions are granted —
        ticking it grants all of them. Changes apply on Save and affect every user holding this role.
      </p>
    </div>
  );
}
