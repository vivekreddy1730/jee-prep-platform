"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui";
import { subjectName } from "@/lib/labels";
import type { Resource } from "@/lib/library";

export function ResourceFinder({ chapters, initialChapter }: { chapters: { id: string; name: string; subject: string }[]; initialChapter: string }) {
  const [chapterId, setChapterId] = useState(initialChapter);
  const [topic, setTopic] = useState("");
  const [data, setData] = useState<{ pinned: Resource[]; curated: Resource[] } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const find = useCallback(async (ch: string, t: string) => {
    if (!ch && !t.trim()) return setData(null);
    const p = new URLSearchParams();
    if (ch) p.set("chapterId", ch);
    if (t.trim()) p.set("topic", t.trim());
    const r = await fetch(`/api/resources?${p}`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
    setData(r);
  }, []);
  useEffect(() => {
    if (initialChapter) void find(initialChapter, "");
  }, [initialChapter, find]);

  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-[1fr,1fr,auto] sm:items-end">
          <Field id="rf-ch" label="Chapter">
            <Select
              id="rf-ch"
              value={chapterId}
              onChange={(e) => {
                setChapterId(e.target.value);
                void find(e.target.value, topic);
              }}
            >
              <option value="">Choose…</option>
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
          <Field id="rf-t" label="Or a specific topic">
            <Input id="rf-t" value={topic} onChange={(e) => setTopic(e.target.value)} onKeyDown={(e) => e.key === "Enter" && find(chapterId, topic)} placeholder="e.g. rolling motion" />
          </Field>
          <Button onClick={() => find(chapterId, topic)}>Find</Button>
        </div>
      </Card>
      {data && (
        <>
          {data.pinned.length > 0 && (
            <Card title="⭐ Pinned by your coach">
              <ul className="space-y-3">
                {data.pinned.map((r) => (
                  <li key={r.id ?? r.url} className="rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="flex-1">{r.title}</b>
                      <Badge tone="brand">{r.source}</Badge>
                      {r.embed ? (
                        <Button variant="secondary" onClick={() => setPlaying(playing === r.embed ? null : r.embed)}>
                          {playing === r.embed ? "Hide video" : "▶ Watch here"}
                        </Button>
                      ) : (
                        <a href={r.url} target="_blank" rel="noopener" className="min-h-tap rounded-lg border border-line px-3 py-2 text-sm">
                          Open
                        </a>
                      )}
                    </div>
                    {playing === r.embed && r.embed && (
                      <div className="mt-3 aspect-video w-full overflow-hidden rounded-lg">
                        <iframe src={r.embed} title={r.title} className="h-full w-full" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Free resources">
            <ul className="grid gap-2 sm:grid-cols-2">
              {data.curated.map((r) => (
                <li key={r.url}>
                  <a href={r.url} target="_blank" rel="noopener" className="flex min-h-tap items-center gap-2 rounded-xl border border-line p-3 hover:bg-bg">
                    <span aria-hidden="true">{r.source === "YouTube" || r.source === "PW" ? "▶️" : "🔗"}</span>
                    <span className="flex-1">{r.title}</span>
                    <Badge>{r.source}</Badge>
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">Links open the free platforms directly; nothing is copied into this app.</p>
          </Card>
        </>
      )}
    </div>
  );
}
