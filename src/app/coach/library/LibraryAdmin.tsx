"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import type { LibraryItem } from "@/lib/library";

export function LibraryAdmin({ items, categories }: { items: LibraryItem[]; categories: Record<string, string> }) {
  const router = useRouter();
  const [category, setCategory] = useState("formulas");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function upload() {
    setBusy(true);
    setMsg(null);
    const fd = new FormData();
    fd.append("category", category);
    fd.append("title", title || file?.name.replace(/\.[^.]+$/, "") || "");
    fd.append("description", description);
    if (file) fd.append("file", file);
    else fd.append("url", url);
    const res = await fetch("/api/library", { method: "POST", body: fd });
    setBusy(false);
    if (!res.ok) return setMsg({ kind: "error", text: (await res.json().catch(() => null))?.error?.message ?? "Upload failed" });
    setMsg({ kind: "ok", text: "Added. She sees it now (with a New badge)." });
    setTitle("");
    setDescription("");
    setFile(null);
    setUrl("");
    router.refresh();
  }
  async function remove(id: string) {
    if (!confirm("Delete this item from the library?")) return;
    await fetch(`/api/library/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <Card title="Add to the library">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="lb-cat" label="Category">
            <Select id="lb-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(categories).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="lb-title" label="Title">
            <Input id="lb-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Physics formula notebook – Rotation" />
          </Field>
          <Field id="lb-file" label="File (PDF, image, Word, Excel; up to 25 MB)">
            <input id="lb-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
          </Field>
          <Field id="lb-url" label="…or a link (https://)">
            <Input id="lb-url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={!!file} placeholder="https://josaa.nic.in/…" />
          </Field>
        </div>
        <div className="mt-3">
          <Field id="lb-desc" label="Short description (optional)">
            <Textarea id="lb-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <Button className="mt-3" onClick={upload} disabled={busy || (!file && !url.trim())}>
          {busy ? "Uploading…" : "Add"}
        </Button>
        {msg && (
          <div className="mt-3">
            <Alert kind={msg.kind}>{msg.text}</Alert>
          </div>
        )}
      </Card>
      <Card title={`Items (${items.length})`}>
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1">
                <b>{i.title}</b> <span className="text-sm text-muted">· {categories[i.category]}</span>
              </span>
              {i.isNew ? <Badge tone="mark">not opened yet</Badge> : <Badge tone="ok">seen</Badge>}
              <Button variant="ghost" onClick={() => remove(i.id)}>
                Delete
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
