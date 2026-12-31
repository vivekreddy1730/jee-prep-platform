"use client";
/** fetch() wrapper for client components: JSON in/out, friendly error messages. */
import { messageFor } from "@/lib/messages";

export class ClientApiError extends Error {
  constructor(public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: json !== undefined ? { "Content-Type": "application/json", ...(rest.headers ?? {}) } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      cache: "no-store",
    });
  } catch {
    throw new ClientApiError("NETWORK", messageFor("NETWORK"));
  }
  const body = res.headers.get("content-type")?.includes("application/json") ? await res.json() : null;
  if (!res.ok) {
    const e = body?.error ?? {};
    throw new ClientApiError(e.code ?? "ERROR", messageFor(e.code, e.message), e.details);
  }
  return body as T;
}

export interface SyllabusTree {
  subjects: { id: string; code: string; name: string; chapters: { id: string; name: string; topics: { id: string; name: string }[] }[] }[];
}
