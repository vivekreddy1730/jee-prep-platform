"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Select } from "@/components/ui";
import { subjectName } from "@/lib/labels";

export function ResourceAdmin({ chapters, pinned }: { chapters: { id: string; name: string; subject: string }[]; pinned: { id: string; title: string; url: string; source: string; chapter: string }[] }) {
  const router = useRouter();
  const [chapterId, setChapterId] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [source, setSource] = useState("YouTube");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function add() {
    setMsg(null);
    const res = await fetch("/api/resources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chapterId: chapterId || null, title, url, source, pinned: true }) });
    if (!res.ok) return setMsg({ kind: "error", text: (await res.json().catch(() => null))?.error?.message ?? "Could not save" });
    setTitle("");
    setUrl("");
    setMsg({ kind: "ok", text: "Pinned." });
    router.refresh();
  }
  async function remove(id: string) {
    await fetch(`/api/resources?id=${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <Card title="Pin a resource">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="rs-ch" label="Chapter">
            <Select id="rs-ch" value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
              <option value="">General (no chapter)</option>
              {["PHY", "CHE", "MAT"].map((s) => (
                <optgroup key={s} label={subjectName(s)}>
                  {chapters.filter((c) => c.subject === s).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field id="rs-src" label="Source">
            <Select id="rs-src" value={source} onChange={(e) => setSource(e.target.value)}>
              {["YouTube", "PW", "NPTEL", "Khan Academy", "Other"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field id="rs-title" label="Title">
            <Input id="rs-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Rolling motion one-shot" />
          </Field>
          <Field id="rs-url" label="Link (https://)">
            <Input id="rs-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
          </Field>
        </div>
        <Button className="mt-3" onClick={add} disabled={!title.trim() || !url.startsWith("https://")}>
          Pin
        </Button>
        {msg && (
          <div className="mt-3">
            <Alert kind={msg.kind}>{msg.text}</Alert>
          </div>
        )}
      </Card>
      <Card title={`Pinned (${pinned.length})`}>
        <ul className="divide-y divide-line">
          {pinned.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <a href={p.url} target="_blank" rel="noopener" className="flex-1 underline">
                {p.title}
              </a>
              <Badge>{p.chapter}</Badge>
              <Badge tone="brand">{p.source}</Badge>
              <Button variant="ghost" onClick={() => remove(p.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
