const TOKEN_KEY = "auth_token";

/**
 * Read the auth token from whichever storage holds it.
 * remember=on  → localStorage  (persists across browser restarts)
 * remember=off → sessionStorage (clears when the browser/tab closes)
 */
export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
}

/** Store the token in the storage matching the remember-me choice. */
export function setAuthToken(token: string, remember: boolean) {
  // Clear both first so a stale token never lingers in the other storage.
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}

export function clearAuthToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}
