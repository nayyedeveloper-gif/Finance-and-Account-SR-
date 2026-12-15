"use client";

import { Button } from "@/components/ui/button";
import { useCan } from "@/lib/access";
import { Eye, Pencil, Trash2 } from "lucide-react";

/** Consistent View / Edit / Delete icon actions for F&A (SR) CRUD tables. */
export function CrudRowActions({
  disabled = false,
  onView,
  onEdit,
  onDelete,
  viewLabel = "View",
  editLabel = "Edit",
  deleteLabel = "Delete",
  permModule,
}: {
  disabled?: boolean;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
  viewLabel?: string;
  editLabel?: string;
  deleteLabel?: string;
  /** Permission module key (e.g. "fa_sr.sales_invoices") — hides Edit/Delete
   *  when the signed-in user lacks `.{update|delete}` on it. */
  permModule?: string;
}) {
  const canEdit = useCan(permModule ? `${permModule}.update` : []);
  const canDelete = useCan(permModule ? `${permModule}.delete` : []);
  const showEdit = !permModule || canEdit;
  const showDelete = !permModule || canDelete;

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={viewLabel}
        disabled={disabled}
        onClick={onView}
      >
        <Eye className="h-4 w-4" />
      </Button>
      {showEdit ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={editLabel}
          disabled={disabled}
          onClick={onEdit}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      ) : null}
      {showDelete ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={deleteLabel}
          disabled={disabled}
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4 text-red-500" />
        </Button>
      ) : null}
    </div>
  );
}
