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
    <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-between gap-2 border-b border-indigo-700/40 bg-indigo-100 px-4 py-2 text-sm text-indigo-950 dark:border-indigo-300/40 dark:bg-indigo-600 dark:text-white">
      <p className="min-w-0 text-indigo-950 dark:text-white">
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
        className="shrink-0 border-indigo-700/50 bg-white text-indigo-900 hover:bg-indigo-50 dark:border-white/50 dark:bg-white/15 dark:text-white dark:hover:bg-white/25 dark:hover:text-white"
      >
        <EyeOff className="mr-1.5 h-3.5 w-3.5" />
        Exit Preview
      </Button>
    </div>
  );
}
