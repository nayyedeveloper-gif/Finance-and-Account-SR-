import Echo from "laravel-echo";
import Pusher from "pusher-js";
import { getApiUrl } from "@/lib/api-url";
import { getAuthToken } from "@/lib/auth-token";

let echoInstance: Echo<any> | null = null;
let echoToken: string | null = null;

export function getEcho(): Echo<any> | null {
  if (typeof window === "undefined") return null;

  // Recreate the connection when the auth token changed (logout/login as a
  // different user) so channel authorization doesn't reuse a stale token.
  const token = getAuthToken();
  if (echoInstance && echoToken === token) return echoInstance;
  if (echoInstance) {
    try { echoInstance.disconnect(); } catch {}
    echoInstance = null;
  }

  const key = process.env.NEXT_PUBLIC_REVERB_APP_KEY;
  const host = process.env.NEXT_PUBLIC_REVERB_HOST || "127.0.0.1";
  const port = process.env.NEXT_PUBLIC_REVERB_PORT || "8080";
  const scheme = process.env.NEXT_PUBLIC_REVERB_SCHEME || "http";

  if (!key) return null;

  echoInstance = new Echo({
    client: new Pusher(key, {
      cluster: "",
      wsHost: host,
      wsPort: Number(port),
      wssPort: Number(port),
      forceTLS: scheme === "https",
      disableStats: true,
      enabledTransports: ["ws", "wss"],
      channelAuthorization: {
        endpoint: `${getApiUrl()}/broadcasting/auth`,
        transport: "ajax",
        headers: {},
      },
    }),
    broadcaster: "reverb",
    authEndpoint: `${getApiUrl()}/broadcasting/auth`,
    auth: {
      headers: {
        Authorization: `Bearer ${token ?? ""}`,
      },
    },
  });

  echoToken = token;
  return echoInstance;
}

/** Pusher/Echo socket id for X-Socket-ID (toOthers broadcasts). */
export function getEchoSocketId(): string | null {
  try {
    return getEcho()?.socketId?.() ?? null;
  } catch {
    return null;
  }
}
