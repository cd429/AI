"use client";
/** Browser-side API client. Sends the double-submit CSRF token on writes and returns the typed error envelope. */
export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public fields?: Record<string, string>, public retryable = false) {
    super(message);
  }
}

export function csrfToken(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|;\s*)meridian_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : "";
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal; headers?: Record<string, string>; form?: FormData } = {}): Promise<T> {
  const method = init.method ?? (init.body !== undefined || init.form ? "POST" : "GET");
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (method !== "GET") headers["x-meridian-csrf"] = csrfToken();
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.body);
  } else if (method !== "GET" && method !== "DELETE") {
    headers["content-type"] = "application/json";
    body = "{}";
  }
  const res = await fetch(path, { method, headers, body, signal: init.signal, credentials: "same-origin", cache: "no-store" });
  const ct = res.headers.get("content-type") ?? "";
  const data = ct.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) {
    const e = (data as { error?: { code: string; message: string; fields?: Record<string, string>; retryable?: boolean } })?.error;
    if (res.status === 401 && typeof window !== "undefined" && e?.code === "unauthorized" && !path.startsWith("/api/auth")) {
      window.dispatchEvent(new CustomEvent("meridian:unauthorized"));
    }
    throw new ApiError(e?.code ?? "http_error", e?.message ?? `Request failed (${res.status})`, res.status, e?.fields, !!e?.retryable);
  }
  return data as T;
}

export function idemKey(prefix = "k"): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return `${prefix}_${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}
