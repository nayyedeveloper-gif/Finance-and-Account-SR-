"use client";

import { TasksTab } from "@/modules/tasks/components";

export default function TasksPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Tasks</h1>
        <p className="text-muted-foreground">
          Sample module — replace with your module description.
        </p>
      </div>

      <TasksTab />
    </div>
  );
}
