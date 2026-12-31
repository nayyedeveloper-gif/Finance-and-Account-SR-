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

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/** Browser calls on a deployed host use that host's own /api/v1. Local dev keeps NEXT_PUBLIC_API_URL. */
export function getApiUrl(): string {
  const configured = normalizeApiUrl(process.env.NEXT_PUBLIC_API_URL);
  if (typeof window === "undefined") return configured;

  const { protocol, hostname, origin } = window.location;
  if (isLocalHost(hostname)) return configured;
  if (protocol !== "http:" && protocol !== "https:") return configured;
  if (!origin || origin === "null") return configured;

  return `${origin}/api/v1`;
}
