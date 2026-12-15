import { create } from "zustand";
import { api } from "@/lib/api";
import { clearAuthToken, getAuthToken, setAuthToken } from "@/lib/auth-token";

export interface User {
  id: string;
  name: string;
  email: string | null;
  username: string;
  phone?: string;
  avatar?: string | null;
  is_super_admin: boolean;
  organization_id: string;
  employee_id?: string | null;
  branch_id: string;
  branch_scope?: string;
  branch_scope_name?: string | null;
  roles?: string[];
  status: string;
  permissions?: string[];
  modules?: string[];
  sections?: string[];
}

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  hydrated: boolean;
  login: (login: string, password: string, remember?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  setAuth: (user: User, token: string) => void;
  hydrate: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  loading: false,
  hydrated: false,

  setAuth: (user, token) => {
    setAuthToken(token, true);
    set({ user, token });
  },

  login: async (login, password, remember = true) => {
    const res = await api.post<{ user: User; token: string }>("/auth/login", {
      login,
      password,
    });
    setAuthToken(res.data.token, remember);
    set({ user: res.data.user, token: res.data.token });
    // Fetch full user data (with permissions & modules)
    try {
      const me = await api.get<User>("/auth/me");
      set({ user: me.data });
    } catch {
      // keep basic user data
    }
  },

  logout: async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // ignore
    }
    clearAuthToken();
    set({ user: null, token: null });
  },

  fetchMe: async () => {
    const token = get().token;
    if (!token) {
      set({ loading: false });
      return;
    }
    set({ loading: true });
    try {
      const res = await api.get<User>("/auth/me");
      set({ user: res.data, loading: false });
    } catch {
      clearAuthToken();
      set({ user: null, token: null, loading: false });
    }
  },

  hydrate: () => {
    if (typeof window === "undefined") return;
    const token = getAuthToken();
    if (token) {
      set({ token, hydrated: true });
    } else {
      set({ hydrated: true });
    }
  },
}));
