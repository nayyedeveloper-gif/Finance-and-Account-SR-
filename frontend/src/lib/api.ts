import { getAuthToken } from "@/lib/auth-token";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080/api/v1";

export interface ApiResponse<T = any> {
  success: boolean;
  data: T;
  message?: string;
  meta?: Record<string, any>;
}

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  code?: string;
  data?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    errors?: Record<string, string[]>,
    code?: string,
    data?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.code = code;
    this.data = data;
  }
}

function getToken(): string | null {
  return getAuthToken();
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = getToken();

  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers as Record<string, string>,
  };

  // Only set Content-Type for non-FormData bodies (browser sets
  // multipart boundary automatically for FormData).
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // Socket id lets Laravel broadcast(...)->toOthers() skip the creating tab
  if (typeof window !== "undefined") {
    try {
      // Lazy require avoids SSR pulling pusher-js into server bundles incorrectly
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getEchoSocketId } = require("@/lib/echo") as typeof import("@/lib/echo");
      const socketId = getEchoSocketId();
      if (socketId) {
        headers["X-Socket-ID"] = socketId;
      }
    } catch {
      // Echo may be unavailable on first paint
    }
  }

  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  let data: any = {};
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else {
    // Non-JSON response (e.g. HTML error page). Don't use the raw body
    // as the error message — it can be a massive HTML page that floods
    // the toast notification. Fall back to a concise generic message.
    await res.text().catch(() => {});
    data = { message: res.statusText || `Request failed (${res.status})` };
  }

  if (!res.ok) {
    throw new ApiError(
      data.message || "An error occurred",
      res.status,
      data.errors,
      typeof data.code === "string" ? data.code : undefined,
      data.data && typeof data.data === "object" ? data.data : undefined,
    );
  }

  return data;
}

export const api = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: "GET" }),
  post: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, {
      method: "POST",
      body: body instanceof FormData ? body : (body !== undefined ? JSON.stringify(body) : undefined),
    }),
  put: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, {
      method: "PUT",
      body: body instanceof FormData ? body : (body !== undefined ? JSON.stringify(body) : undefined),
    }),
  patch: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, {
      method: "PATCH",
      body: body instanceof FormData ? body : (body !== undefined ? JSON.stringify(body) : undefined),
    }),
  delete: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, {
      method: "DELETE",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
};
