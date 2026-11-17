"use client";

import { useState } from "react";
import type { ModuleWithSections } from "@/modules/auth/types";

interface PermissionTreeProps {
  modules: ModuleWithSections[] | undefined;
  selectedIds: string[];
  onToggle: (permId: string) => void;
  onToggleSection: (permIds: string[], allChecked: boolean) => void;
  onToggleModule: (permIds: string[], allChecked: boolean) => void;
  inheritedIds?: string[];
}

export function PermissionTree({ modules, selectedIds, onToggle, onToggleSection, onToggleModule, inheritedIds = [] }: PermissionTreeProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const filtered = modules?.filter((mod) => mod.sections.length > 0) ?? [];

  if (filtered.length === 0) {
    return <p className="text-sm text-muted-foreground">No permissions available.</p>;
  }

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-2">
      {filtered.map((mod) => {
        const allPermIds = mod.sections.flatMap((s) => s.permissions.map((p) => p.id));
        const allChecked = allPermIds.length > 0 && allPermIds.every((id) => selectedIds.includes(id));
        const someChecked = allPermIds.some((id) => selectedIds.includes(id));
        const inheritedCount = allPermIds.filter((id) => inheritedIds.includes(id)).length;
        const isCollapsed = collapsed[mod.id];

        return (
          <div key={mod.id} className={`border rounded-lg ${mod.is_enabled ? "" : "opacity-50"}`}>
            <div className="flex items-center gap-2 p-3">
              <button type="button" onClick={() => toggleCollapse(mod.id)} className="text-xs text-muted-foreground hover:text-foreground">
                {isCollapsed ? "\u25B6" : "\u25BC"}
              </button>
              <input
                type="checkbox"
                checked={allChecked}
                ref={(el) => { if (el) el.indeterminate = !allChecked && someChecked; }}
                onChange={() => onToggleModule(allPermIds, allChecked)}
                className="h-4 w-4"
              />
              <h4 className="font-medium text-sm flex-1">{mod.display_name}</h4>
              {!mod.is_enabled && <span className="text-xs text-muted-foreground">(disabled)</span>}
              {inheritedCount > 0 && (
                <span className="text-xs text-blue-600 dark:text-blue-400">{inheritedCount} from role</span>
              )}
            </div>
            {!isCollapsed && (
              <div className="ml-6 mr-3 mb-3 space-y-2">
                {mod.sections.map((sec) => {
                  const secPermIds = sec.permissions.map((p) => p.id);
                  const secAllChecked = secPermIds.length > 0 && secPermIds.every((id) => selectedIds.includes(id));
                  const secInherited = secPermIds.filter((id) => inheritedIds.includes(id));

                  return (
                    <div key={sec.id} className="space-y-1">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={secAllChecked}
                          onChange={() => onToggleSection(secPermIds, secAllChecked)}
                          className="h-4 w-4"
                        />
                        <span className="text-sm text-muted-foreground">{sec.description || sec.display_name}</span>
                        {secInherited.length > 0 && (
                          <span className="text-xs text-blue-500 dark:text-blue-400">({secInherited.length} inherited)</span>
                        )}
                      </div>
                      <div className="ml-6 flex flex-wrap gap-2">
                        {sec.permissions.map((perm) => {
                          const isInherited = inheritedIds.includes(perm.id);
                          const isSelected = selectedIds.includes(perm.id);
                          return (
                            <label
                              key={perm.id}
                              className={`flex items-center gap-1.5 text-xs border rounded-md px-2 py-1 cursor-pointer hover:bg-accent ${
                                isInherited && !isSelected ? "border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40" : ""
                              } ${isSelected ? "border-amber-400 bg-amber-50 dark:border-amber-500 dark:bg-amber-950/40" : ""}`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => onToggle(perm.id)}
                                className="h-3 w-3"
                              />
                              <span title={perm.name}>{perm.action}</span>
                              {isInherited && !isSelected && <span className="text-blue-400 text-[10px]">role</span>}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
