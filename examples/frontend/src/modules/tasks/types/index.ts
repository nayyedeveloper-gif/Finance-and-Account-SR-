export interface Task {
  id: string;
  title: string;
  description?: string;
  status: "pending" | "in_progress" | "done" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  due_date?: string;
  branch_id?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface TaskInput {
  title: string;
  description?: string;
  priority?: Task["priority"];
  due_date?: string;
}

export interface PaginatedTasks {
  data: Task[];
  current_page: number;
  last_page: number;
  total: number;
}
