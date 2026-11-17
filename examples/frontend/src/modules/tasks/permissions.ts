// Permission names mirror the SECTIONS config in the backend
// TasksServiceProvider: tasks.<section>.<action>.
// Use with user.permissions from the auth store to gate UI controls.

export function hasTasksPermission(
  permissions: string[],
  action: string,
  isSuperAdmin = false,
): boolean {
  if (isSuperAdmin) return true;
  return permissions.includes(`tasks.tasks.${action}`);
}
