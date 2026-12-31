"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Badge, Button, buttonClass, Card, Field, Input, Select, Table } from "@/components/ui";
import { ImportBox } from "@/components/ImportBox";
import { api } from "@/lib/client-api";

export interface TemplateRow {
  id: string;
  name: string;
  validFrom: string;
  validTo: string;
  isActive: boolean;
  batch: string;
  slots: number;
}

export function TimetableAdmin({ templates, batches }: { templates: TemplateRow[]; batches: { id: string; name: string }[] }) {
  const router = useRouter();
  const [batchId, setBatchId] = useState(batches[0]?.id ?? "");
  const [name, setName] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [replace, setReplace] = useState(true);
  const [msg, setMsg] = useState("");

  async function act(id: string, body: Record<string, unknown> | null) {
    setMsg("");
    try {
      if (body) await api(`/api/admin/timetable/${id}`, { method: "PATCH", json: body });
      else if (confirm("Delete this timetable, its slots and the students' logs for it?")) await api(`/api/admin/timetable/${id}`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <Card title="Timetables">
        {templates.length === 0 ? (
          <p className="text-muted">No timetables yet. Upload one below.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Batch</th>
                <th>Dates</th>
                <th>Slots</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td>{t.batch}</td>
                  <td>
                    {t.validFrom} → {t.validTo}
                  </td>
                  <td>{t.slots}</td>
                  <td>{t.isActive ? <Badge tone="ok">Active</Badge> : <Badge>Off</Badge>}</td>
                  <td className="whitespace-nowrap">
                    <Button variant="ghost" className="text-sm" onClick={() => act(t.id, { isActive: !t.isActive })}>
                      {t.isActive ? "Turn off" : "Turn on"}
                    </Button>
                    <Button variant="ghost" className="text-sm" onClick={() => act(t.id, null)}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {msg && <Alert kind="error">{msg}</Alert>}
      </Card>

      <Card title="Upload a timetable">
        <p className="mb-3 text-sm text-muted">
          Works with the template or with the institute&apos;s 57-day workbook as it is (the <i>57 Days Daily Timetable</i> sheet is found automatically). Study rows are linked to chapters from the text before “:” in the topic.
        </p>
        <div className="mb-3">
          <a className={buttonClass("secondary")} href="/api/templates/timetable?format=xlsx">
            Download template
          </a>
        </div>
        <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="tt-batch" label="Batch">
            <Select id="tt-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="tt-name" label="Name" hint="e.g. Class 11 · Nov–Dec plan">
            <Input id="tt-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="tt-from" label="Valid from" hint="Optional for dated timetables">
            <Input id="tt-from" type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
          </Field>
          <Field id="tt-to" label="Valid to" hint="Optional for dated timetables">
            <Input id="tt-to" type="date" value={validTo} onChange={(e) => setValidTo(e.target.value)} />
          </Field>
        </div>
        <label className="mb-3 flex items-center gap-2">
          <input type="checkbox" className="h-5 w-5" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Turn off this batch&apos;s other timetables after importing
        </label>
        <ImportBox
          endpoint="/api/admin/timetable/import"
          ready={!!batchId}
          extra={() => ({ batchId, name, validFrom, validTo, replace: String(replace) })}
          onDone={() => router.refresh()}
          summary={(r) => {
            const byAct = (r.byActivity ?? {}) as Record<string, number>;
            const preview = (r.preview ?? []) as { date: string | null; start: string; end: string; activity: string; chapter: string | null; title: string }[];
            return (
              <div className="mt-1 space-y-2 text-sm">
                <ul className="list-disc pl-5">
                  <li>
                    Sheet: <b>{String(r.sheet)}</b> (header on row {String(r.headerRow)})
                  </li>
                  <li>
                    {String(r.total)} slots over {String(r.days)} days ({String(r.validFrom)} → {String(r.validTo)})
                  </li>
                  <li>
                    By type:{" "}
                    {Object.entries(byAct)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(" · ")}
                  </li>
                  <li>
                    {String(r.chaptersLinked)} chapters linked · {String(r.studySlotsWithoutChapter)} study slots without a chapter
                  </li>
                  {((r.unmatchedHeadings as string[]) ?? []).length > 0 && <li>Not matched to a chapter: {(r.unmatchedHeadings as string[]).join(" | ")}</li>}
                  {!!r.created && <li>Saved {String(r.created)} slots.</li>}
                </ul>
                {preview.length > 0 && (
                  <details>
                    <summary className="cursor-pointer">First rows</summary>
                    <ul className="mt-1 space-y-0.5">
                      {preview.map((p, i) => (
                        <li key={i}>
                          {p.date} {p.start}–{p.end} · {p.activity} · {p.chapter ?? "—"} · {p.title}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            );
          }}
        />
      </Card>

      <Card title="Upload the exam schedule">
        <p className="mb-3 text-sm text-muted">Each row creates a draft test with the chosen pattern and batch. Faculty then add questions and publish it.</p>
        <div className="mb-3">
          <a className={buttonClass("secondary")} href="/api/templates/exam_schedule?format=xlsx">
            Download template
          </a>
        </div>
        <ImportBox
          endpoint="/api/admin/exam-schedule/import"
          label="Create draft tests"
          onDone={() => router.refresh()}
          summary={(r, dry) => (
            <p className="text-sm">
              {String(r.valid)} of {String(r.total)} rows are valid.{!dry && ` Created ${String(r.createdTests)} draft tests (see Tests).`}
            </p>
          )}
        />
      </Card>
    </div>
  );
}
