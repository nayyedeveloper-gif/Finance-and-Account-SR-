const FALLBACK_API_URL = "http://127.0.0.1:8080/api/v1";

export function normalizeApiUrl(raw?: string | null): string {
  const value = (raw ?? FALLBACK_API_URL).trim().replace(/\/+$/, "");

  if (!/^https?:\/\/\S+\/api\/v1$/i.test(value)) {
    throw new Error(
      `NEXT_PUBLIC_API_URL must be an http(s) URL ending in /api/v1. Received: ${value || "(empty)"}`,
    );
  }

  return value;
}

export const API_URL = normalizeApiUrl(process.env.NEXT_PUBLIC_API_URL);
