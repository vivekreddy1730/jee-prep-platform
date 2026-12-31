"use client";
/**
 * Notification bell. Fetches once on load and when opened (no constant polling: saves data on slow phones).
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";

interface Item {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ items: Item[]; unread: number }>("/api/notifications");
      setItems(r.items);
      setUnread(r.unread);
    } catch {
      /* offline: keep what we have */
    }
  }, []);

  useEffect(() => {
    load();
    const onFocus = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function markAll() {
    await api("/api/notifications/read", { method: "POST", json: { ids: "all" } }).catch(() => {});
    setUnread(0);
    setItems((all) => all.map((i) => ({ ...i, read_at: i.read_at ?? new Date().toISOString() })));
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="relative flex min-h-tap min-w-tap items-center justify-center rounded-lg hover:bg-bg"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute right-1 top-1 min-w-[18px] rounded-full bg-bad px-1 text-center text-[11px] font-bold leading-[18px] text-white">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-[min(22rem,90vw)] rounded-xl border border-line bg-surface shadow-lg" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <b>Notifications</b>
            {unread > 0 && (
              <button type="button" className="text-sm underline" onClick={markAll}>
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {items.length === 0 && <li className="px-3 py-4 text-muted">Nothing yet.</li>}
            {items.map((n) => {
              const inner = (
                <>
                  <div className={`text-sm ${n.read_at ? "" : "font-semibold"}`}>
                    {!n.read_at && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-brand" aria-label="unread" />}
                    {n.title}
                  </div>
                  {n.body && <div className="line-clamp-2 text-xs text-muted">{n.body}</div>}
                  <div className="text-[11px] text-muted">{new Date(n.created_at).toLocaleString("en-IN")}</div>
                </>
              );
              return (
                <li key={n.id} className="border-b border-line last:border-0">
                  {n.link ? (
                    <Link href={n.link} className="block px-3 py-2 hover:bg-bg" onClick={() => api("/api/notifications/read", { method: "POST", json: { ids: [n.id] } }).catch(() => {})}>
                      {inner}
                    </Link>
                  ) : (
                    <div className="px-3 py-2">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="border-t border-line px-3 py-2 text-sm">
            <Link href="/settings/notifications" className="underline">
              Notification settings
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
