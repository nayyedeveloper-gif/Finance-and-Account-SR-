"use client";

import { Button } from "@/components/ui/button";
import { useFaSrPreviewStore } from "@/modules/fa-sr/fa-sr-preview-store";
import { EyeOff } from "lucide-react";

export function FaSrPreviewBanner() {
  const previewUser = useFaSrPreviewStore((s) => s.previewUser);
  const exitPreview = useFaSrPreviewStore((s) => s.exitPreview);

  if (!previewUser) return null;

  const scope =
    previewUser.role === "administrator"
      ? "အားလုံး"
      : previewUser.branch_name || "—";

  return (
    <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/30 bg-indigo-500/15 px-4 py-2 text-sm text-indigo-950 dark:bg-indigo-500/20 dark:text-indigo-100">
      <p className="min-w-0">
        <span className="font-semibold">Preview mode</span>
        {" — viewing as "}
        <span className="font-medium">{previewUser.name}</span>
        {" ("}
        {previewUser.role === "administrator" ? "Administrator" : "Staff"}
        {", "}
        {scope}
        {")"}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={exitPreview}
        className="shrink-0 border-indigo-500/40 bg-background/80 text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-200"
      >
        <EyeOff className="mr-1.5 h-3.5 w-3.5" />
        Exit Preview
      </Button>
    </div>
  );
}
