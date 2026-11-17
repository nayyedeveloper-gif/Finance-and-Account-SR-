"use client";

import { useState } from "react";
import { useTasks, useTaskMutations } from "@/modules/tasks/hooks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2 } from "lucide-react";

export function TasksTab() {
  const { data, loading, refetch } = useTasks();
  const { createTask, updateTask, deleteTask, loading: mutating } = useTaskMutations();
  const [title, setTitle] = useState("");

  const tasks = data?.data ?? [];

  const handleCreate = async () => {
    if (!title.trim()) return;
    const result = await createTask({ title: title.trim() });
    if (result) {
      setTitle("");
      refetch();
    }
  };

  const handleToggleDone = async (id: string, current: string) => {
    const result = await updateTask(id, {
      status: current === "done" ? "pending" : "done",
    });
    if (result) refetch();
  };

  const handleDelete = async (id: string) => {
    const result = await deleteTask(id);
    if (result !== null) refetch();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle>Tasks</CardTitle>
        <div className="flex items-center gap-2">
          <Input
            placeholder="New task title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            className="w-56"
          />
          <Button onClick={handleCreate} disabled={mutating || !title.trim()}>
            {mutating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Add
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.map((task) => (
              <TableRow key={task.id}>
                <TableCell className="font-medium">{task.title}</TableCell>
                <TableCell>{task.status}</TableCell>
                <TableCell>{task.priority}</TableCell>
                <TableCell>{task.due_date ?? "—"}</TableCell>
                <TableCell className="text-right space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleDone(task.id, task.status)}
                    disabled={mutating}
                  >
                    {task.status === "done" ? "Reopen" : "Done"}
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => handleDelete(task.id)}
                    disabled={mutating}
                  >
                    Delete
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {tasks.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                  No tasks yet
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
