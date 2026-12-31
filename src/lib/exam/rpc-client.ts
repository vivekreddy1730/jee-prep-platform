"use client";
/** Same shape as supabase.rpc() but goes through /api/exam/rpc (the session cookie is httpOnly). */
export async function examRpc<T = unknown>(fn: "start_attempt" | "sync_attempt" | "submit_attempt", args: Record<string, unknown>): Promise<{ data: T | null; error: { message: string; code?: string } | null }> {
  try {
    const res = await fetch("/api/exam/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fn, args }), cache: "no-store" });
    const body = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: { message: body?.error?.code ?? "NETWORK", code: String(res.status) } };
    return body as { data: T | null; error: { message: string; code?: string } | null };
  } catch {
    return { data: null, error: { message: "Failed to fetch" } };
  }
}
