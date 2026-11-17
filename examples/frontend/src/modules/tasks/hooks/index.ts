import { useApi, useApiMutation } from "@/lib/use-api";
import type { Task, TaskInput, PaginatedTasks } from "@/modules/tasks/types";

// Endpoints are relative to NEXT_PUBLIC_API_URL (.../api/v1).
// These must match the route prefix in the module's Routes/api.php.

export function useTasks(status?: string) {
  const endpoint = status ? `/tasks?status=${status}` : "/tasks";
  return useApi<PaginatedTasks>(endpoint);
}

export function useTask(id: string | null) {
  return useApi<Task>(id ? `/tasks/${id}` : null);
}

export function useTaskMutations() {
  const { mutate, loading } = useApiMutation();

  const createTask = (input: TaskInput) =>
    mutate<Task>("/tasks", "POST", input, "Task created");

  const updateTask = (id: string, body: Partial<TaskInput> & { status?: Task["status"] }) =>
    mutate<Task>(`/tasks/${id}`, "PUT", body, "Task updated");

  const deleteTask = (id: string) =>
    mutate<void>(`/tasks/${id}`, "DELETE", undefined, "Task deleted");

  return { createTask, updateTask, deleteTask, loading };
}
