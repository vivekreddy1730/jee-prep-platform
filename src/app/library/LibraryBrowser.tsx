"use client";
/** Library: categories, search, "New" badges and an in-app viewer (PDF / image) with a download link. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Input } from "@/components/ui";
import type { LibraryItem } from "@/lib/library";

export function LibraryBrowser({ items: initial, categories, openId }: { items: LibraryItem[]; categories: Record<string, string>; openId: string | null }) {
  const [items, setItems] = useState(initial);
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [viewer, setViewer] = useState<{ title: string; url: string; mime: string | null } | null>(null);
  const [err, setErr] = useState("");

  const shown = useMemo(
    () => items.filter((i) => (!cat || i.category === cat) && (!q.trim() || `${i.title} ${i.description}`.toLowerCase().includes(q.trim().toLowerCase()))),
    [items, cat, q],
  );

  const open = useCallback(async (id: string) => {
    setErr("");
    const res = await fetch(`/api/library/${id}`, { cache: "no-store" });
    const b = await res.json().catch(() => null);
    if (!res.ok) return setErr(b?.error?.message ?? "Could not open the file.");
    setItems((all) => all.map((x) => (x.id === id ? { ...x, isNew: false } : x)));
    const item = initial.find((x) => x.id === id);
    if (!b.mimeType && b.url && !item?.hasFile) return window.open(b.url, "_blank", "noopener");
    setViewer({ title: b.title, url: b.url, mime: b.mimeType });
  }, [initial]);

  useEffect(() => {
    if (openId) void open(openId);
  }, [openId, open]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Category">
        <Button variant={cat === "" ? "primary" : "secondary"} onClick={() => setCat("")} aria-pressed={cat === ""}>
          All ({items.length})
        </Button>
        {Object.entries(categories).map(([k, label]) => {
          const n = items.filter((i) => i.category === k).length;
          if (!n) return null;
          const fresh = items.filter((i) => i.category === k && i.isNew).length;
          return (
            <Button key={k} variant={cat === k ? "primary" : "secondary"} onClick={() => setCat(k)} aria-pressed={cat === k}>
              {label} ({n}){fresh ? ` · ${fresh} new` : ""}
            </Button>
          );
        })}
      </div>
      <Input placeholder="Search the library…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the library" />
      {err && <Alert kind="error">{err}</Alert>}
      {shown.length === 0 ? (
        <Alert>Nothing here yet. Your coach&apos;s uploads appear here instantly.</Alert>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => open(i.id)} className="flex h-full w-full flex-col items-start gap-1 rounded-2xl border border-line bg-surface p-4 text-left shadow-sm hover:bg-bg">
                <span className="flex w-full items-center gap-2">
                  <span aria-hidden="true" className="text-2xl">
                    {i.mimeType?.startsWith("image/") ? "🖼️" : i.mimeType === "application/pdf" ? "📄" : i.url && !i.hasFile ? "🔗" : "📁"}
                  </span>
                  <b className="flex-1">{i.title}</b>
                  {i.isNew && <Badge tone="mark">New</Badge>}
                </span>
                <span className="text-xs text-muted">{categories[i.category]} · {new Date(i.createdAt).toLocaleDateString("en-IN")}</span>
                {i.description && <span className="line-clamp-2 text-sm text-muted">{i.description}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {viewer && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/70 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label={viewer.title}>
          <div className="flex items-center gap-2 rounded-t-xl bg-surface px-3 py-2">
            <b className="flex-1 truncate">{viewer.title}</b>
            <a href={viewer.url} target="_blank" rel="noopener" className="min-h-tap rounded-lg border border-line px-3 py-2 text-sm">
              Open / download
            </a>
            <Button variant="secondary" onClick={() => setViewer(null)}>
              Close
            </Button>
          </div>
          <div className="flex-1 overflow-auto rounded-b-xl bg-white">
            {viewer.mime?.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={viewer.url} alt={viewer.title} className="mx-auto max-w-full" />
            ) : viewer.mime === "application/pdf" ? (
              <iframe src={viewer.url} title={viewer.title} className="h-full min-h-[70vh] w-full" />
            ) : (
              <p className="p-6 text-black">
                This file type opens outside the app.{" "}
                <a className="underline" href={viewer.url} target="_blank" rel="noopener">
                  Open it
                </a>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
