import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Alert, LinkButton } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { loadPerformanceReport } from "@/lib/performance-report";
import { ApiError } from "@/lib/api";
import { fmtSeconds } from "@/lib/labels";
import type { Outcome } from "@/core/scoring";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Performance Analysis Report" };
export const dynamic = "force-dynamic";

const OUT_CLASS: Record<Outcome, string> = { correct: "rpt-c", partial: "rpt-p", wrong: "rpt-w", unattempted: "rpt-u" };
const STATUS_CLASS = { Strong: "rpt-badge-ok", Moderate: "rpt-badge-warn", Weak: "rpt-badge-bad" } as const;

function QNums({ items }: { items: { no: number; outcome: Outcome }[] }) {
  return (
    <>
      {items.map((q, i) => (
        <span key={q.no}>
          <span className={OUT_CLASS[q.outcome]}>{q.no}</span>
          {i < items.length - 1 ? ", " : ""}
        </span>
      ))}
    </>
  );
}

export default async function ReportPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const ctx = await requirePage("student", "admin", "faculty");
  let loaded;
  try {
    loaded = await loadPerformanceReport(attemptId, ctx);
  } catch (e) {
    if (e instanceof ApiError && e.code === "NOT_SUBMITTED") {
      return (
        <AppShell profile={ctx.profile}>
          <Alert>
            This exam is still in progress. <a className="underline" href={`/exam/${attemptId}`}>Continue it</a>.
          </Alert>
        </AppShell>
      );
    }
    throw e;
  }
  if (!loaded) notFound();
  const r = loaded.report;
  const footer = `${r.header.title} | Performance Analysis Report`;

  return (
    <AppShell profile={ctx.profile}>
      <style>{`@page { size: A4; margin: 12mm 10mm 14mm; @bottom-center { content: "${footer.replace(/"/g, "")} | Page " counter(page) " of " counter(pages); font: 8pt "Segoe UI", sans-serif; color: #555; } }`}</style>
      <div className="no-print mb-3 flex flex-wrap gap-2">
        <PrintButton />
        <LinkButton href={`/results/${attemptId}/review`}>Review answers &amp; solutions</LinkButton>
        <LinkButton href="/errors" variant="secondary">Error Notebook</LinkButton>
        <LinkButton href={ctx.profile.role === "student" ? "/reports" : "/coach"} variant="secondary">
          All reports
        </LinkButton>
      </div>

      <article className="rpt">
        <header className="rpt-head">
          <h1>PERFORMANCE ANALYSIS REPORT</h1>
          <p>
            {r.header.title.toUpperCase()} &nbsp;|&nbsp; {r.header.patternLabel} &nbsp;|&nbsp; {r.header.subjects}
          </p>
        </header>
        <table className="rpt-meta">
          <tbody>
            <tr>
              <td>
                <b>Date of Exam:</b> {r.header.date}
              </td>
              <td>
                <b>Duration:</b> {r.header.duration}
              </td>
              <td>
                <b>Maximum Marks:</b> {r.header.maxMarks}
              </td>
            </tr>
            <tr>
              <td>
                <b>Evaluated against:</b> Official Answer Key
              </td>
              <td>
                <b>Marking:</b> {r.header.marking}
              </td>
              <td>
                <b>Academic Coordinator:</b> {r.header.coordinator}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="rpt-cards">
          <div>
            <span>TOTAL SCORE</span>
            <b>
              {r.cards.score} / {r.cards.max}
            </b>
            <small>{r.cards.percentOfMax}% of maximum marks</small>
          </div>
          <div>
            <span>ATTEMPTED</span>
            <b>
              {r.cards.attempted} / {r.cards.total}
            </b>
            <small>{r.cards.unattempted} questions left unattempted</small>
          </div>
          <div>
            <span>ACCURACY</span>
            <b>{r.cards.accuracy}%</b>
            <small>
              {r.cards.correct} correct out of {r.cards.attempted} attempted
            </small>
          </div>
          <div>
            <span>NEGATIVE MARKS</span>
            <b>−{r.cards.negative}</b>
            <small>{r.cards.wrong} wrong answers</small>
          </div>
        </div>

        <div className="rpt-cheer">
          🌟 {r.message}
          {r.targetLine && <div className="rpt-target">{r.targetLine}</div>}
        </div>

        <h2>1. SUBJECT-WISE SCORECARD</h2>
        <table className="rpt-t">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Score / {r.subjects[0]?.max ?? ""}</th>
              <th>Correct</th>
              <th>Wrong</th>
              <th>Unattempted</th>
              <th>Accuracy</th>
              {r.sectionColumns.map((c) => (
                <th key={c}>{c} marks</th>
              ))}
              <th>Time</th>
              <th>Verdict</th>
            </tr>
          </thead>
          <tbody>
            {r.subjects.map((s) => (
              <tr key={s.subject}>
                <td>
                  <b>{s.name}</b>
                </td>
                <td className="num">
                  <b>{s.score}</b>
                </td>
                <td className="num rpt-c">{s.correct}</td>
                <td className="num rpt-w">{s.wrong}</td>
                <td className="num rpt-u">{s.unattempted}</td>
                <td className="num">{s.accuracy}%</td>
                {s.sections.map((x) => (
                  <td key={x.label} className="num">
                    {x.marks} / {x.max}
                  </td>
                ))}
                <td className="num">{fmtSeconds(s.timeSeconds)}</td>
                <td>
                  <span className={`rpt-badge rpt-badge-${s.tone}`}>{s.verdict}</span>
                </td>
              </tr>
            ))}
            <tr className="rpt-total">
              <td>
                <b>Total</b>
              </td>
              <td className="num">
                <b>{r.totals.score}</b>
              </td>
              <td className="num">{r.totals.correct}</td>
              <td className="num">{r.totals.wrong}</td>
              <td className="num">{r.totals.unattempted}</td>
              <td className="num">{r.totals.accuracy}%</td>
              {r.totals.sections.map((x) => (
                <td key={x.label} className="num">
                  {x.marks} / {x.max}
                </td>
              ))}
              <td className="num">{fmtSeconds(r.totals.timeSeconds)}</td>
              <td />
            </tr>
          </tbody>
        </table>

        <div className="rpt-two">
          <div>
            <h3>Section-wise performance</h3>
            <table className="rpt-t">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Unatt.</th>
                  <th>Marks</th>
                </tr>
              </thead>
              <tbody>
                {r.sectionWise.map((s) => (
                  <tr key={s.label}>
                    <td>
                      {s.label} ({s.questions} Q)
                    </td>
                    <td className="num rpt-c">{s.correct}</td>
                    <td className="num rpt-w">{s.wrong}</td>
                    <td className="num rpt-u">{s.unattempted}</td>
                    <td className="num">
                      <b>{s.marks}</b> / {s.max}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h3>Difficulty-wise performance</h3>
            <table className="rpt-t">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Questions</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Unatt.</th>
                  <th>Marks</th>
                </tr>
              </thead>
              <tbody>
                {r.difficultyWise.map((d) => (
                  <tr key={d.level}>
                    <td>{d.level}</td>
                    <td className="num">{d.questions}</td>
                    <td className="num rpt-c">{d.correct}</td>
                    <td className="num rpt-w">{d.wrong}</td>
                    <td className="num rpt-u">{d.unattempted}</td>
                    <td className="num">
                      <b>{d.marks}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {r.pyq.count > 0 && (
          <p className="rpt-box">
            <b>Previous-year questions (PYQs):</b> {r.pyq.count} in the paper → {r.pyq.correct} correct, {r.pyq.wrong} wrong, {r.pyq.unattempted} unattempted.{" "}
            {r.pyq.items.map((q, i) => (
              <span key={q.no}>
                Q.{q.no} <span className={OUT_CLASS[q.outcome]}>{q.outcome === "correct" ? "Correct" : q.outcome === "wrong" ? "Wrong" : q.outcome === "partial" ? "Partly correct" : "Unattempted"}</span>
                {i < r.pyq.items.length - 1 ? ", " : "."}
              </span>
            ))}
          </p>
        )}
        <h3>Compared with previous tests</h3>
        <table className="rpt-t">
          <thead>
            <tr>
              <th>Test</th>
              <th>Date</th>
              <th>Score</th>
              <th>% of max</th>
            </tr>
          </thead>
          <tbody>
            {r.comparison.map((c) => (
              <tr key={c.name + c.date} className={c.current ? "rpt-total" : ""}>
                <td>{c.current ? <b>{c.name} (this test)</b> : c.name}</td>
                <td>{c.date.split("-").reverse().join("-")}</td>
                <td className="num">
                  {c.score} / {c.max}
                </td>
                <td className="num">{c.max ? Math.round((c.score / c.max) * 1000) / 10 : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="rpt-break">2. KEY OBSERVATIONS</h2>
        <ol className="rpt-box rpt-list">
          {r.observations.map((o, i) => (
            <li key={i}>
              <b>{o.lead}</b> {o.text}
            </li>
          ))}
        </ol>

        <h2>3. TOPIC-WISE STRENGTH MAP</h2>
        <p className="rpt-note">Strong = ≥ 75% of the topic&apos;s questions correct · Moderate = 50–74% · Weak = below 50% (wrong or unattempted both count as not secured).</p>
        {r.topicMap.map((t) => (
          <div key={t.subject}>
            <h3>{t.name}</h3>
            <table className="rpt-t">
              <thead>
                <tr>
                  <th>Topic</th>
                  <th>Questions</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Unatt.</th>
                  <th>Secured</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row) => (
                  <tr key={row.topic}>
                    <td>{row.topic}</td>
                    <td>
                      <QNums items={row.questions} />
                    </td>
                    <td className="num">{row.correct}</td>
                    <td className="num">{row.wrong}</td>
                    <td className="num">{row.unattempted}</td>
                    <td className="num">
                      {row.secured}/{row.total}
                    </td>
                    <td className="num">
                      <span className={`rpt-badge ${STATUS_CLASS[row.status]}`}>{row.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <p className="rpt-note">
          Question numbers are coloured: <span className="rpt-c">correct</span>, <span className="rpt-w">wrong</span>, <span className="rpt-u">unattempted</span>.
        </p>

        <h2>4. STRONG FUNDAMENTALS vs WEAK AREAS</h2>
        <div className="rpt-two">
          <div className="rpt-box">
            <h3 className="rpt-c">✔ STRONG FUNDAMENTALS</h3>
            {r.strong.length ? (
              <ul>
                {r.strong.map((s) => (
                  <li key={s.subject}>
                    <b>{s.subject}:</b> {s.topics.join(", ")}.
                  </li>
                ))}
              </ul>
            ) : (
              <p>Building up: no topic is above 75% yet. The plan below targets the quickest wins.</p>
            )}
          </div>
          <div className="rpt-box">
            <h3 className="rpt-w">✘ WEAK AREAS (priority order)</h3>
            {r.weak.length ? (
              <ol>
                {r.weak.map((w) => (
                  <li key={w.title}>
                    <b>{w.title}:</b> {w.detail}
                  </li>
                ))}
              </ol>
            ) : (
              <p>No weak topic in this paper. Excellent!</p>
            )}
          </div>
        </div>

        <h2 className="rpt-break">5. MISTAKE ANALYSIS (EVERY WRONG ANSWER)</h2>
        {r.mistakes.length ? (
          <table className="rpt-t rpt-small">
            <thead>
              <tr>
                <th>Q.</th>
                <th>Topic</th>
                <th>Marked</th>
                <th>Key</th>
                <th>Error type</th>
                <th>What went wrong</th>
                <th>How to fix</th>
              </tr>
            </thead>
            <tbody>
              {r.mistakes.map((m) => (
                <tr key={m.no}>
                  <td className="num">
                    <b>{m.no}</b>
                  </td>
                  <td>{m.topic}</td>
                  <td className="num rpt-w">{m.marked}</td>
                  <td className="num rpt-c">{m.key}</td>
                  <td>{m.errorType}</td>
                  <td>{m.wrong}</td>
                  <td>{m.fix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <p className="rpt-box">{r.errorSummary}</p>

        <h2>6. UNATTEMPTED QUESTIONS – MARKS LEFT ON THE TABLE</h2>
        {r.unattempted.length > 0 && (
          <table className="rpt-t">
            <thead>
              <tr>
                <th>Q.</th>
                <th>Subject</th>
                <th>Topic</th>
                <th>Level</th>
                <th>Key</th>
              </tr>
            </thead>
            <tbody>
              {r.unattempted.map((u) => (
                <tr key={u.no}>
                  <td className="num">{u.no}</td>
                  <td>{u.subject}</td>
                  <td>{u.topic}</td>
                  <td className="num">{u.level}</td>
                  <td className="num">{u.key}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="rpt-box">
          <b>Potential score:</b> {r.potential}
        </p>

        <h2 className="rpt-break">7. ACTION PLAN FOR NEXT WEEK (fits the existing timetable)</h2>
        <table className="rpt-t">
          <thead>
            <tr>
              <th>When</th>
              <th>Task</th>
              <th>Target</th>
            </tr>
          </thead>
          <tbody>
            {r.plan.map((p, i) => (
              <tr key={i}>
                <td>{p.when}</td>
                <td>{p.task}</td>
                <td>{p.target}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="rpt-box">
          <h3>Exam strategy for the next test</h3>
          <ul>
            {r.strategy.map((s) => (
              <li key={s}>{s}</li>
            ))}
            <li>
              <b>{r.nextTarget}</b>
            </li>
          </ul>
        </div>

        <h2 className="rpt-break">8. QUESTION-WISE RESPONSE SHEET</h2>
        <table className="rpt-t rpt-small">
          <thead>
            <tr>
              <th>Q.</th>
              <th>Subject</th>
              <th>Topic</th>
              <th>Level</th>
              <th>Key</th>
              <th>Marked</th>
              <th>Result</th>
              <th>Time</th>
              <th>Marks</th>
            </tr>
          </thead>
          <tbody>
            {r.sheet.map((q) => (
              <tr key={q.no}>
                <td className="num">
                  {q.no}
                  {q.pyq ? " ★" : ""}
                </td>
                <td>{q.subject}</td>
                <td>{q.topic}</td>
                <td className="num">{q.level}</td>
                <td className="num">{q.key}</td>
                <td className="num">{q.marked}</td>
                <td className={`num ${OUT_CLASS[q.outcome]}`}>
                  <b>{q.result}</b>
                </td>
                <td className="num">{q.time ? fmtSeconds(q.time) : "—"}</td>
                <td className={`num ${OUT_CLASS[q.outcome]}`}>{q.marks > 0 ? `+${q.marks}` : q.marks}</td>
              </tr>
            ))}
            <tr className="rpt-total">
              <td colSpan={8} className="num">
                <b>Total</b>
              </td>
              <td className="num">
                <b>{r.totalMarks}</b>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="rpt-note">
          ★ = previous-year JEE question.{r.timeline.attemptOrder.length ? ` Attempt order (first look): Q.${r.timeline.attemptOrder.slice(0, 30).join(", ")}${r.timeline.attemptOrder.length > 30 ? "…" : ""}.` : ""}
        </p>
      </article>
    </AppShell>
  );
}
