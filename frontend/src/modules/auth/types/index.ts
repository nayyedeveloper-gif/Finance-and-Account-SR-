export interface User {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  phone: string | null;
  avatar: string | null;
  is_super_admin: boolean;
  organization_id: string;
  branch_id: string;
  branch_scope: string;
  branch_scope_name?: string | null;
  status: string;
  last_login_at?: string | null;
  created_at: string;
  updated_at: string;
  branch?: { id: string; name: string };
  roles?: Role[];
  direct_permissions?: Permission[];
  direct_modules?: { id: string; name: string; display_name: string }[];
  direct_sections?: { id: string; name: string; display_name: string; module_id: string }[];
}

export interface Role {
  id: string;
  name: string;
  display_name: string | null;
  description: string | null;
  is_system: boolean;
  sort_order: number;
  permissions?: Permission[];
  users_count?: number;
}

export interface Permission {
  id: string;
  name: string;
  action: string;
  display_name: string;
  is_system: boolean;
}

export interface Section {
  id: string;
  name: string;
  display_name: string;
  description?: string | null;
  is_assignable?: boolean;
  permissions: Permission[];
}

export interface ModuleWithSections {
  id: string;
  name: string;
  display_name: string;
  is_enabled: boolean;
  is_system: boolean;
  sections: Section[];
}

export interface Module {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  is_enabled: boolean;
  is_system: boolean;
  sort_order: number;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
}

export interface ModuleUpdateHistory {
  id: string;
  organization_id: string;
  module_id: string;
  version: string;
  title: string;
  update_notes: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  module?: Module;
  updater?: { id: string; name: string };
}

export interface PaginatedResponse<T> {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface AccessMatrixCell {
  id: string;
  name: string;
}

export interface AccessMatrixModule {
  key: string;
  label: string;
  actions: Record<string, AccessMatrixCell[]>;
}

export interface AccessMatrix {
  columns: string[];
  modules: AccessMatrixModule[];
}
