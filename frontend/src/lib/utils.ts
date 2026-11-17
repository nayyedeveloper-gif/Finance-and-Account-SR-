import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Turn a Laravel public-disk relative path (or absolute URL) into a browser-usable URL.
 * Always rewrites `/storage/...` to the API host so APP_URL mismatches don't break images.
 */
export function storageUrl(path?: string | null): string | null {
  if (!path) return null;
  const trimmed = String(path).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("blob:") || trimmed.startsWith("data:")) return trimmed;
  if (/\/storage\/?$/i.test(trimmed)) return null;

  const api = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080/api/v1";
  const origin = api.replace(/\/api\/v\d+\/?$/i, "").replace(/\/$/, "");

  const storageMatch = trimmed.match(/\/storage\/(.+)$/i);
  if (storageMatch?.[1]) {
    return `${origin}/storage/${storageMatch[1]}`;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const clean = trimmed.replace(/^\/?(storage\/)?/i, "");
  return clean ? `${origin}/storage/${clean}` : null;
}
