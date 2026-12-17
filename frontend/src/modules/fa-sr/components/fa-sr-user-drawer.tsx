"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  useFaSrBranches,
  useFaSrUser,
  useFaSrUserMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrUser, FaSrUserRole } from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Loader2, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type FaSrUserDrawerRequest = {
  id: string | null;
  mode: "view" | "edit";
};

interface Props {
  request: FaSrUserDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

type Draft = {
  name: string;
  email: string;
  password: string;
  role: FaSrUserRole;
  branch_id: string | null;
  is_active: boolean;
};

const emptyDraft = (): Draft => ({
  name: "",
  email: "",
  password: "",
  role: "staff",
  branch_id: null,
  is_active: true,
});

function draftFromUser(u: FaSrUser): Draft {
  return {
    name: u.name,
    email: u.email,
    password: "",
    role: u.role,
    branch_id: u.branch_id,
    is_active: u.is_active,
  };
}

export function FaSrUserDrawer({ request, onClose, onSaved }: Props) {
  const isNew = !!request && request.id === null;
  const editable = request?.mode === "edit";
  const { data: loaded, loading: loadingUser } = useFaSrUser(
    request && request.id ? request.id : null,
  );
  const { data: branches } = useFaSrBranches();
  const { createUser, updateUser, loading: saving } = useFaSrUserMutations();

  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (!request) {
      setVisible(false);
      const t = setTimeout(() => setRendered(false), 200);
      return () => clearTimeout(t);
    }
    setRendered(true);
    setError(null);
    if (isNew) setDraft(emptyDraft());
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request, isNew]);

  useEffect(() => {
    if (loaded && request?.id) setDraft(draftFromUser(loaded));
  }, [loaded, request?.id]);

  useEffect(() => {
    if (draft.role === "administrator" && draft.branch_id !== null) {
      setDraft((d) => ({ ...d, branch_id: null }));
    }
  }, [draft.role, draft.branch_id]);

  const branchOptions = useMemo(
    () =>
      (branches ?? []).map((b) => ({
        value: b.id,
        label: branchLabel(b),
        searchKeywords: `${b.name} ${b.code ?? ""} ${b.mtl_shop_no ?? ""}`,
      })),
    [branches],
  );

  const requestClose = () => {
    setVisible(false);
    setTimeout(onClose, 180);
  };

  const title = isNew
    ? "အသုံးပြုသူအသစ်ဖန်တီးမည်"
    : editable
      ? "အသုံးပြုသူ ပြင်ဆင်မည်"
      : "အသုံးပြုသူ အသေးစိတ်";

  const save = async () => {
    setError(null);
    if (!draft.name.trim()) {
      setError("Name is required");
      return;
    }
    if (!draft.email.trim()) {
      setError("Email is required");
      return;
    }
    if (isNew && !draft.password) {
      setError("Password is required");
      return;
    }
    if (draft.role === "staff" && !draft.branch_id) {
      setError("Staff users must select a specific branch");
      return;
    }

    const payload = {
      name: draft.name.trim(),
      email: draft.email.trim(),
      role: draft.role,
      branch_id: draft.role === "administrator" ? null : draft.branch_id,
      is_active: draft.is_active,
      ...(draft.password ? { password: draft.password } : {}),
    };

    const res = isNew
      ? await createUser(payload)
      : request?.id
        ? await updateUser(request.id, payload)
        : null;

    if (res !== null) {
      onSaved();
      requestClose();
    }
  };

  if (!rendered) return null;

  const readOnly = !editable;

  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "fixed inset-y-0 right-0 flex h-dvh max-h-dvh w-full max-w-lg flex-col overflow-hidden border-l border-border bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="shrink-0 flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                F&A (SR) Users
              </p>
              <h2 className="text-lg font-semibold text-foreground">{title}</h2>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={requestClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {loadingUser && request?.id ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : (
            <div className="space-y-4">
              <Field label="အမည် / Name">
                <Input
                  className={inputCls}
                  value={draft.name}
                  disabled={readOnly}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </Field>

              <Field label="အီးမေးလ် / Email">
                <Input
                  type="email"
                  className={inputCls}
                  value={draft.email}
                  disabled={readOnly}
                  onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                />
              </Field>

              {editable ? (
                <Field
                  label={
                    isNew
                      ? "Password"
                      : "Password (optional — leave blank to keep current)"
                  }
                >
                  <Input
                    type="password"
                    className={inputCls}
                    value={draft.password}
                    autoComplete="new-password"
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, password: e.target.value }))
                    }
                  />
                </Field>
              ) : null}

              <Field label="အခန်းကဏ္ဍ / Role">
                {readOnly ? (
                  <p className="text-sm text-foreground">
                    {draft.role === "administrator" ? "Administrator" : "Staff"}
                  </p>
                ) : (
                  <SegmentedPillToggle
                    variant="wide"
                    fill
                    value={draft.role}
                    onChange={(v) =>
                      setDraft((d) => ({
                        ...d,
                        role: v as FaSrUserRole,
                        branch_id: v === "administrator" ? null : d.branch_id,
                      }))
                    }
                    options={[
                      { value: "administrator", label: "Administrator" },
                      { value: "staff", label: "Staff" },
                    ]}
                  />
                )}
              </Field>

              <Field label="ဆိုင်ခွဲ / Branch Scope">
                {draft.role === "administrator" ? (
                  <p className="rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-sm text-foreground">
                    အားလုံး (All Branches)
                  </p>
                ) : readOnly ? (
                  <p className="text-sm text-foreground">
                    {draft.branch_id
                      ? branchOptions.find((b) => b.value === draft.branch_id)?.label ||
                        "—"
                      : "—"}
                  </p>
                ) : (
                  <SearchableSelect
                    value={draft.branch_id ?? ""}
                    onChange={(v) =>
                      setDraft((d) => ({ ...d, branch_id: v || null }))
                    }
                    options={branchOptions}
                    placeholder="Select branch…"
                    searchThreshold={6}
                  />
                )}
              </Field>

              <Field label="အခြေအနေ / Status">
                {readOnly ? (
                  <p className="text-sm text-foreground">
                    {draft.is_active ? "အသက်ဝင် (Active)" : "Inactive"}
                  </p>
                ) : (
                  <SegmentedPillToggle
                    variant="wide"
                    fill
                    value={draft.is_active ? "active" : "inactive"}
                    onChange={(v) =>
                      setDraft((d) => ({ ...d, is_active: v === "active" }))
                    }
                    options={[
                      { value: "active", label: "Active" },
                      { value: "inactive", label: "Inactive" },
                    ]}
                  />
                )}
              </Field>

              {error ? (
                <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              ) : null}
            </div>
          )}
        </div>

        {editable ? (
          <div className="shrink-0 flex items-center justify-end gap-2 border-t border-border/80 bg-white px-5 py-4 dark:bg-slate-900">
            <Button type="button" variant="outline" onClick={requestClose}>
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              Save User
            </Button>
          </div>
        ) : (
          <div className="shrink-0 flex items-center justify-end border-t border-border/80 bg-white px-5 py-4 dark:bg-slate-900">
            <Button type="button" variant="outline" onClick={requestClose}>
              Close
            </Button>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
