import { useApi, useApiMutation } from "@/lib/use-api";
import type { User, Role, Permission, Module, ModuleWithSections, Branch, ModuleUpdateHistory, PaginatedResponse, AccessMatrix } from "@/modules/auth/types";

// Users
export function useUsers() {
  return useApi<PaginatedResponse<User>>("/admin/users");
}

export function useUser(id: string | null) {
  return useApi<User>(id ? `/admin/users/${id}` : null);
}

export function useUserMutations() {
  const { mutate, loading } = useApiMutation();

  const createUser = (data: Partial<User> & { password: string; role_ids?: string[] }) =>
    mutate<User>("/admin/users", "POST", data, "User created successfully");

  const updateUser = (id: string, data: Partial<User> & { password?: string }) =>
    mutate<User>(`/admin/users/${id}`, "PUT", data, "User updated successfully");

  const deleteUser = (id: string) =>
    mutate(`/admin/users/${id}`, "DELETE", undefined, "User deleted successfully");

  const assignRoles = (id: string, roleIds: string[]) =>
    mutate<Role[]>(`/admin/users/${id}/roles`, "POST", { role_ids: roleIds }, "Roles assigned successfully");

  return { createUser, updateUser, deleteUser, assignRoles, loading };
}

// Roles
export function useRoles() {
  return useApi<PaginatedResponse<Role>>("/admin/roles");
}

export function useRole(id: string | null) {
  return useApi<Role>(id ? `/admin/roles/${id}` : null);
}

export function useRoleMutations() {
  const { mutate, loading } = useApiMutation();

  const createRole = (data: Partial<Role> & { permission_ids?: string[] }) =>
    mutate<Role>("/admin/roles", "POST", data, "Role created successfully");

  const updateRole = (id: string, data: Partial<Role>) =>
    mutate<Role>(`/admin/roles/${id}`, "PUT", data, "Role updated successfully");

  const deleteRole = (id: string) =>
    mutate(`/admin/roles/${id}`, "DELETE", undefined, "Role deleted successfully");

  const assignPermissions = (id: string, permissionIds: string[]) =>
    mutate<Permission[]>(`/admin/roles/${id}/permissions`, "POST", { permission_ids: permissionIds }, "Permissions assigned successfully");

  return { createRole, updateRole, deleteRole, assignPermissions, loading };
}

// Modules + Permissions
export function useModules() {
  return useApi<Module[]>("/admin/modules");
}

export function usePermissions() {
  return useApi<ModuleWithSections[]>("/admin/permissions");
}

export function useBranches() {
  return useApi<Branch[]>("/admin/branches");
}

export function useModuleMutations() {
  const { mutate, loading } = useApiMutation();

  const toggleModule = (id: string) =>
    mutate<Module>(`/admin/modules/${id}/toggle`, "PATCH", undefined, "Module toggled successfully");

  return { toggleModule, loading };
}

// Module Update Histories
export function useModuleUpdateHistories(moduleId?: string) {
  const endpoint = moduleId
    ? `/module-update-histories?module_id=${moduleId}`
    : "/module-update-histories";
  return useApi<ModuleUpdateHistory[]>(endpoint);
}

export function useModuleUpdateHistoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createHistory = (data: { module_id: string; version: string; title: string; update_notes?: string }) =>
    mutate<ModuleUpdateHistory>("/admin/module-update-histories", "POST", data, "Update history created successfully");

  const updateHistory = (id: string, data: Partial<{ module_id: string; version: string; title: string; update_notes: string | null }>) =>
    mutate<ModuleUpdateHistory>(`/admin/module-update-histories/${id}`, "PUT", data, "Update history updated successfully");

  const deleteHistory = (id: string) =>
    mutate(`/admin/module-update-histories/${id}`, "DELETE", undefined, "Update history deleted successfully");

  return { createHistory, updateHistory, deleteHistory, loading };
}

// User & Access Management
export function useAccessMatrix() {
  return useApi<AccessMatrix>("/admin/access-matrix");
}

export function useUserAccessMutations() {
  const { mutate, loading } = useApiMutation();

  const resetPassword = (id: string) =>
    mutate<{ temporary_password: string }>(`/admin/users/${id}/reset-password`, "POST", undefined, "Password reset");

  const toggleStatus = (id: string) =>
    mutate<User>(`/admin/users/${id}/toggle-status`, "POST", undefined, "Status updated");

  return { resetPassword, toggleStatus, loading };
}
