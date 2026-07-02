export const API_BASE = import.meta.env.VITE_API_URL ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) msg = j.error;
    } catch {}
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function fileUrl(paperlessId: number, kind: "preview" | "download" | "thumb") {
  return `${API_BASE}/api/files/${paperlessId}/${kind}`;
}

// SSO uses top-level browser navigation (not fetch) so the OAuth redirects are
// full-page and the provider cookies flow correctly.
export function ssoStartUrl(provider: string) {
  return `${API_BASE}/api/auth/sso/${provider}/start`;
}
