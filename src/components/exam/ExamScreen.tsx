"use client";
/**
 * The NTA-style test screen. Works on PC (side palette) and phones/tablets (palette drawer,
 * bottom action bar). In "demo" mode nothing touches the server.
 *
 * Saving: answers live in memory, are copied to localStorage on every change, and are synced to the
 * server every 30 s and after Save & Next (at most once per 10 s) as ONE small write per student.
 * Time: the server's ends_at is the only deadline; the screen shows ends_at − server-now.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { QuestionView } from "./QuestionView";
import { Palette } from "./Palette";
import { Preferences } from "@/components/a11y/Preferences";
import { examRpc } from "@/lib/exam/rpc-client";
import { clearBackup, currentQuestion, readBackup, useExam, writeBackup, type ViolationKind } from "@/lib/exam/store";
import { detectDevice, fullscreenSupported, readCookie } from "@/lib/exam/device";
import { enterFullscreen, useLockdown } from "@/lib/exam/useLockdown";
import type { CamStatus } from "./WebcamMonitor";
import { secondScreen, windowTooSmall } from "@/lib/exam/useLockdown";
import { DEMO_KEYS, DEMO_META, DEMO_PAPER, DEMO_SECTIONS } from "@/lib/exam/demo-paper";
import { codeFromRpcError, messageFor } from "@/lib/messages";
import { clockOffset, crossedWarnings, formatRemaining, remainingMs } from "@/core/timer";
import { shufflePaper } from "@/core/shuffle";
import { scoreAttempt, type AttemptScore, type ResponseInput } from "@/core/scoring";
import type { Paper } from "@/core/paper";

// Lazy-load heavy/conditional exam UI so initial JS on /exam and /demo stays smaller.
const WebcamMonitor = dynamic(() => import("./WebcamMonitor").then((m) => m.WebcamMonitor), { ssr: false });
const SubmitDialog = dynamic(() => import("./SubmitDialog").then((m) => m.SubmitDialog), { ssr: false });

const SYNC_INTERVAL_MS = 30_000;
const MIN_SYNC_GAP_MS = 10_000;
const VIOLATION_TEXT: Record<ViolationKind, string> = {
  fullscreen_exit: "You left full screen.",
  tab_switch: "You switched to another tab or app.",
  blur: "Another window was focused.",
};

type Props = ({ mode: "live"; attemptId: string } | { mode: "demo" }) & { organizer?: string };

export function ExamScreen(props: Props) {
  const router = useRouter();
  const live = props.mode === "live";
  const attemptId = live ? props.attemptId : "demo";

  const s = useExam();
  const organizer = props.organizer ?? "Academic Coordinator";
  const [cam, setCam] = useState<CamStatus>("asking");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [needFullscreen, setNeedFullscreen] = useState(false);
  const [away, setAway] = useState(false);
  const [startBlock, setStartBlock] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [violation, setViolation] = useState<string | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [demoResult, setDemoResult] = useState<AttemptScore | null>(null);
  const [submitNote, setSubmitNote] = useState<string | null>(null);

  const submitting = useRef(false);
  const syncing = useRef(false);
  const lastSyncAt = useRef(0);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevRemaining = useRef<number | null>(null);

  // ------------------------------------------------------------------ load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!live) {
        useExam.getState().init({
          mode: "demo",
          attemptId: "demo",
          sessionId: "demo",
          paper: DEMO_PAPER,
          responses: {},
          seq: 0,
          endsAt: new Date(Date.now() + DEMO_PAPER.durationMinutes * 60_000).toISOString(),
          offset: 0,
          violationCount: 0,
        });
        return;
      }
      try {
        const claimRes = await fetch("/api/session/claim", { method: "POST", cache: "no-store" });
        const claim = await claimRes.json().catch(() => null);
        if (!claimRes.ok) return setFatal(messageFor(claim?.error?.code ?? "NETWORK", claim?.error?.message));
        const sid: string = claim.sessionId;
        const t0 = Date.now();
        const stRes = await fetch(`/api/attempts/${attemptId}/state`, { cache: "no-store" });
        const t1 = Date.now();
        const st = await stRes.json();
        if (!stRes.ok) return setLoadError(messageFor(st.error?.code, st.error?.message));
        if (st.status !== "in_progress") return router.replace(`/results/${attemptId}`);
        let offset = clockOffset(st.serverNow, t0, t1);
        let endsAt: string = st.endsAt;

        if (!st.onThisDevice) {
          // Continue on this device (allowed once the other device has been silent for 2 minutes).
          const r0 = Date.now();
          const { data, error } = await examRpc<{ ends_at: string; server_now: string }>("start_attempt", {
            p_test_id: st.testId,
            p_session_id: sid,
            p_device: { type: detectDevice(), ua: navigator.userAgent },
          });
          if (error) return setFatal(messageFor(codeFromRpcError(error), error.message));
          endsAt = data!.ends_at;
          offset = clockOffset(data!.server_now, r0, Date.now());
        }

        const pRes = await fetch(`/api/attempts/${attemptId}/paper`, { cache: "no-store" });
        const paperBody = await pRes.json();
        if (!pRes.ok) return setLoadError(messageFor(paperBody.error?.code, paperBody.error?.message));
        const paper = paperBody as Paper;
        const shuffled: Paper = {
          ...paper,
          sections: shufflePaper(paper.sections, st.shuffleSeed, { questions: paper.shuffleQuestions, options: paper.shuffleOptions }),
        };

        const local = readBackup(attemptId);
        const useLocal = !!local && local.seq > st.seq;
        if (cancelled) return;
        useExam.getState().init({
          mode: "live",
          attemptId,
          sessionId: sid,
          paper: shuffled,
          responses: useLocal ? local!.responses : st.responses,
          seq: Math.max(st.seq, local?.seq ?? 0),
          endsAt,
          offset,
          violationCount: st.violationCount,
          pendingViolations: local?.pendingViolations ?? [],
          current: local?.current ?? 0,
        });
        // If the device copy is newer, make sure it reaches the server.
        useExam.setState({ syncedSeq: st.seq, dirty: useLocal || (local?.pendingViolations?.length ?? 0) > 0 });
      } catch {
        setLoadError(messageFor("NETWORK"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, attemptId, router]);

  // ------------------------------------------------------------------ local backup (every change, throttled)
  useEffect(() => {
    if (!live) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = useExam.subscribe((st) => {
      if (st.phase !== "ready" || t) return;
      t = setTimeout(() => {
        t = null;
        const x = useExam.getState();
        writeBackup(attemptId, { seq: x.seq, responses: x.responses, pendingViolations: x.pendingViolations, current: x.current, savedAt: Date.now() });
      }, 800);
    });
    return () => {
      unsub();
      if (t) clearTimeout(t);
    };
  }, [live, attemptId]);

  // ------------------------------------------------------------------ submit
  const finish = useCallback(() => {
    clearBackup(attemptId);
    useExam.getState().setPhase("submitted");
    router.replace(`/results/${attemptId}`);
  }, [attemptId, router]);

  const doSubmit = useCallback(
    async (reason: "manual" | "time_up" | "violations") => {
      if (submitting.current) return;
      submitting.current = true;
      useExam.getState().setPhase("submitting");
      setShowSubmit(false);

      if (!live) {
        const st = useExam.getState();
        const responses: Record<string, ResponseInput> = {};
        for (const [qid, e] of Object.entries(st.responses)) responses[qid] = { answer: e.a, status: e.s, timeSpent: e.t };
        setDemoResult(scoreAttempt(DEMO_SECTIONS, DEMO_KEYS, DEMO_META, responses));
        useExam.getState().setPhase("submitted");
        if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
        return;
      }

      // Keep trying until the server confirms. If the device dies, the server submits the last saved copy.
      for (let attempt = 0; ; attempt++) {
        const st = useExam.getState();
        const { data, error } = await examRpc("submit_attempt", {
          p_attempt_id: attemptId,
          p_session_id: st.sessionId,
          p_seq: st.seq + 1,
          p_responses: st.responses,
          p_reason: reason,
        });
        if (!error && data) {
          if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
          return finish();
        }
        const code = codeFromRpcError(error);
        if (code === "SESSION_MISMATCH" || code === "NOT_FOUND") {
          setFatal(messageFor(code));
          return;
        }
        setSubmitNote(`Submitting… no connection yet (try ${attempt + 1}). Keep this page open — your answers are saved on this device.`);
        await new Promise((r) => setTimeout(r, Math.min(5_000 * (attempt + 1), 20_000)));
      }
    },
    [live, attemptId, finish],
  );

  // ------------------------------------------------------------------ sync
  const doSync = useCallback(async () => {
    if (!live || syncing.current) return;
    const st = useExam.getState();
    if (st.phase !== "ready") return;
    syncing.current = true;
    lastSyncAt.current = Date.now();
    let seq = st.seq;
    if (st.dirty && seq <= st.syncedSeq) {
      seq = st.syncedSeq + 1;
      useExam.setState({ seq });
    }
    const sent = st.pendingViolations;
    const t0 = Date.now();
    try {
      const { data: res, error } = await examRpc<{ accepted_seq: number; ends_at: string; server_now: string; violation_count: number; status: string; force_submit: boolean }>("sync_attempt", {
        p_attempt_id: attemptId,
        p_session_id: st.sessionId,
        p_seq: seq,
        p_responses: useExam.getState().responses,
        p_violations: sent,
      });
      if (error) {
        const code = codeFromRpcError(error);
        if (code === "SESSION_MISMATCH" || code === "NOT_FOUND" || code === "NOT_AUTHENTICATED") setFatal(messageFor(code));
        useExam.setState({ online: false });
        return;
      }
      const t1 = Date.now();
      const data = res!;
      useExam.setState((x) => ({
        online: true,
        syncedSeq: Math.max(x.syncedSeq, data.accepted_seq),
        // Still dirty only if something changed while this request was in flight.
        dirty: x.seq !== seq ? x.dirty : false,
        pendingViolations: x.pendingViolations.slice(sent.length),
        endsAt: data.ends_at,
        offset: clockOffset(data.server_now, t0, t1),
        // Server count (deduplicated) + violations that happened after this request was sent.
        violationCount: data.violation_count + (x.pendingViolations.length - sent.length),
      }));
      if (data.status !== "in_progress") return finish();
      if (data.force_submit) void doSubmit("violations");
    } catch {
      useExam.setState({ online: false });
    } finally {
      syncing.current = false;
    }
  }, [live, attemptId, finish, doSubmit]);

  /** Sync soon, but never more than once per 10 seconds. */
  const requestSync = useCallback(() => {
    if (!live || syncTimer.current) return;
    const wait = Math.max(0, MIN_SYNC_GAP_MS - (Date.now() - lastSyncAt.current));
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null;
      void doSync();
    }, wait);
  }, [live, doSync]);

  useEffect(() => {
    if (!live || s.phase !== "ready") return;
    const id = setInterval(() => void doSync(), SYNC_INTERVAL_MS);
    const onOnline = () => void doSync();
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", onOnline);
    };
  }, [live, s.phase, doSync]);

  // ------------------------------------------------------------------ clock: per-question time, countdown, warnings, auto-submit
  useEffect(() => {
    if (s.phase !== "ready" && s.phase !== "submitting") return;
    const id = setInterval(() => {
      const st = useExam.getState();
      if (started && document.visibilityState === "visible") st.tick();
      const left = remainingMs(st.endsAt, st.offset, Date.now());
      setRemaining(left);
      if (prevRemaining.current !== null) {
        const crossed = crossedWarnings(prevRemaining.current, left);
        if (crossed.length) setNotice(`${Math.min(...crossed)} minutes left. Unsaved choices are not counted — press Save & Next.`);
      }
      prevRemaining.current = left;
      if (left <= 0 && st.phase === "ready") void doSubmit("time_up");
    }, 1000);
    return () => clearInterval(id);
  }, [s.phase, started, doSubmit]);

  // ------------------------------------------------------------------ lockdown
  const onViolation = useCallback(
    (kind: ViolationKind) => {
      const st = useExam.getState();
      if (st.phase !== "ready" || !started) return;
      st.addViolation(kind);
      const count = useExam.getState().violationCount;
      const max = st.paper?.maxViolations ?? 0;
      setViolation(
        `${VIOLATION_TEXT[kind]} This is recorded (${count}${max ? ` of ${max}` : ""}).` +
          (max && count >= max ? " The test is being submitted." : max ? ` At ${max} the test is submitted automatically.` : ""),
      );
      if (max && count >= max) void doSubmit("violations");
      else void doSync();
    },
    [started, doSubmit, doSync],
  );

  useLockdown({
    enabled: started && s.phase === "ready",
    onViolation,
    onFullscreenLost: () => fullscreenSupported() && setNeedFullscreen(true),
    onAway: setAway,
  });

  // ------------------------------------------------------------------ keyboard shortcuts
  useEffect(() => {
    if (!started || s.phase !== "ready" || showSubmit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = useExam.getState();
      const cq = currentQuestion(st);
      if (!cq) return;
      const k = e.key.toLowerCase();
      if (["1", "2", "3", "4"].includes(k) && cq.q.type !== "numerical") {
        const opt = cq.q.options[Number(k) - 1];
        if (!opt) return;
        if (cq.q.type === "multi") {
          const cur = st.draft && "keys" in st.draft ? st.draft.keys : [];
          const next = cur.includes(opt.key) ? cur.filter((x) => x !== opt.key) : [...cur, opt.key];
          st.setDraft(next.length ? { keys: next } : null);
        } else st.setDraft({ keys: [opt.key] });
      } else if (k === "s") {
        st.saveAndNext();
        requestSync();
      } else if (k === "m") {
        st.markAndNext();
        requestSync();
      } else if (k === "c") st.clear();
      else if (e.key === "ArrowRight") st.next();
      else if (e.key === "ArrowLeft") st.prev();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, s.phase, showSubmit, requestSync]);

  // ------------------------------------------------------------------ render
  if (fatal) return <Blocking title="Test paused on this device" text={fatal} action={<Link href="/login" className="underline">Sign in again</Link>} />;
  if (loadError) return <Blocking title="Could not open the test" text={loadError} action={<button className="underline" onClick={() => location.reload()}>Try again</button>} />;
  if (demoResult) return <DemoResult score={demoResult} />;
  if (s.phase === "loading" || !s.paper) return <Blocking title="Loading your test…" text="Please wait. This needs internet only once." />;

  const cq = currentQuestion(s);
  if (!cq) return <Blocking title="This test has no questions" text="Please contact your faculty." />;
  const sectionItems = s.flat.filter((f) => f.sectionIndex === cq.item.sectionIndex);
  const lowTime = remaining !== null && remaining <= 5 * 60_000;
  const unsynced = live && (s.seq > s.syncedSeq || s.pendingViolations.length > 0);

  const needCam = live ? !!s.paper.webcamChecks : false; // /demo does not require a camera; live exams still obey webcamChecks
  const camReady = !needCam || cam === "ready";
  const camEl = needCam ? <WebcamMonitor attemptId={attemptId} active={started && s.phase === "ready"} onStatus={setCam} practice={!live} /> : null;
  const organizerLabel = (
    <div className="pointer-events-none fixed left-2 top-2 z-[55] rounded-md border border-line bg-surface/95 px-2 py-0.5 text-[11px] font-semibold text-muted shadow-sm" aria-label={`Exam Organizer / Controller: ${organizer}`}>
      Exam Organizer / Controller: <span className="text-fg">{organizer}</span>
    </div>
  );

  if (!started || needFullscreen) {
    return (
      <>
      {camEl}
      {organizerLabel}
      <Blocking
        title={started ? "Return to full screen" : s.paper.title}
        text={
          started
            ? "The test must stay in full screen. Leaving it was recorded."
            : `Duration ${s.paper.durationMinutes} minutes · ${s.flat.length} questions. ${fullscreenSupported() ? "The test opens in full screen." : ""} ${live ? "" : "This is a practice run; nothing is saved."}`
        }
        action={
          <div className="space-y-2">
          <button
            className="min-h-tap rounded-lg bg-brand px-6 py-2 text-lg font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!camReady}
            title={camReady ? undefined : "Turn the camera on first"}
            onClick={async () => {
              if (secondScreen()) return setStartBlock("A second screen is connected. Disconnect it (or set Windows to show on one screen only) to start the exam.");
              setStartBlock(null);
              await enterFullscreen();
              setNeedFullscreen(false);
              setAway(false);
              setStarted(true);
            }}
          >
            {started ? "Back to the test" : remaining !== null && remaining < s.paper.durationMinutes * 60_000 - 5000 ? "Continue the test" : "Begin the test"}
          </button>
          {!camReady && <p className="text-sm text-bad">The camera must be on before the exam can begin.</p>}
          {startBlock && <p className="max-w-md text-sm font-semibold text-bad">{startBlock}</p>}
          </div>
        }
      />
      </>
    );
  }

  const save = () => {
    s.saveAndNext();
    requestSync();
  };
  const mark = () => {
    s.markAndNext();
    requestSync();
  };

  return (
    <div className="flex min-h-screen select-none flex-col bg-bg pb-28 lg:pb-0">
      {camEl}
      {away && (
        <div className="fixed inset-0 z-[58] flex items-center justify-center bg-[#0b1220] p-6 text-center text-white" role="alertdialog" aria-modal="true" aria-labelledby="away-title">
          <div className="max-w-md">
            <h2 id="away-title" className="text-2xl font-bold">
              Exam hidden
            </h2>
            <p className="mt-2 text-white/85">
              The exam window lost focus (another tab, app, window or screen). Questions stay hidden until you come back. This was recorded
              {s.paper.maxViolations ? ` — warning ${s.violationCount} of ${s.paper.maxViolations}` : ""}. The timer keeps running.
            </p>
            {(windowTooSmall() || secondScreen()) && <p className="mt-2 font-semibold text-amber-300">Make the browser full size and use one screen only.</p>}
            <button
              type="button"
              className="mt-5 min-h-tap rounded-lg bg-white px-6 py-2 text-lg font-semibold text-[#12355b]"
              onClick={async () => {
                await enterFullscreen();
                if (!windowTooSmall() && !secondScreen()) setAway(false);
              }}
            >
              Return to the exam
            </button>
          </div>
        </div>
      )}
      {/* Top bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface px-3 py-2">
        <div className="mr-auto min-w-0">
          <h1 className="truncate font-semibold">{s.paper.title}</h1>
          <p className="truncate text-[11px] font-semibold text-muted">
            Exam Organizer / Controller: <span className="text-fg">{organizer}</span>
          </p>
        </div>
        {live && (
          <span className={`text-sm ${s.online ? "text-muted" : "font-semibold text-bad"}`} role="status">
            {!s.online ? "Reconnecting… answers saved on this device" : unsynced ? "Saving…" : "All answers saved"}
          </span>
        )}
        {s.violationCount > 0 && <span className="text-sm text-bad">Warnings: {s.violationCount}</span>}
        <Preferences compact />
        <div role="timer" aria-label="Time left" className={`rounded-lg px-3 py-1 font-mono text-xl font-bold ${lowTime ? "bg-bad text-white" : "bg-bg"}`}>
          {remaining === null ? "--:--" : formatRemaining(remaining)}
        </div>
      </header>

      {notice && (
        <div role="alert" className="flex items-center justify-between gap-2 bg-amber-500/15 px-4 py-2">
          <span>{notice}</span>
          <button className="min-h-tap px-2 underline" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}
      {submitNote && <div role="status" className="bg-bad/10 px-4 py-2 font-medium">{submitNote}</div>}

      {/* Section tabs */}
      <nav aria-label="Sections" className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-2">
        {s.paper.sections.map((sec, i) => {
          const first = s.flat.findIndex((f) => f.sectionIndex === i);
          const active = i === cq.item.sectionIndex;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => first >= 0 && s.goTo(first)}
              className={`min-h-tap whitespace-nowrap border-b-4 px-3 text-sm font-medium ${active ? "border-brand text-brand" : "border-transparent"}`}
              aria-current={active ? "true" : undefined}
            >
              {sec.title}
            </button>
          );
        })}
      </nav>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-4 p-3">
        {/* Question */}
        <main className="min-w-0 flex-1 rounded-xl border border-line bg-surface p-4">
          <QuestionView
            q={cq.q}
            number={cq.item.number}
            sectionTitle={cq.section.title}
            marking={cq.section.marking}
            draft={s.draft}
            onChange={(a) => s.setDraft(a)}
          />
          {/* Desktop actions */}
          <div className="mt-6 hidden flex-wrap gap-2 border-t border-line pt-4 lg:flex">
            <ActionButtons onSave={save} onMark={mark} onClear={s.clear} onPrev={s.prev} onNext={s.next} first={s.current === 0} last={s.current === s.flat.length - 1} />
          </div>
        </main>

        {/* Desktop palette */}
        <aside className="hidden w-72 shrink-0 space-y-4 rounded-xl border border-line bg-surface p-4 lg:block" aria-label="Question palette">
          <h2 className="font-semibold">{cq.section.title}</h2>
          <Palette items={sectionItems} responses={s.responses} current={s.current} onJump={s.goTo} />
          <button type="button" onClick={() => setShowSubmit(true)} className="min-h-tap w-full rounded-lg bg-bad font-semibold text-white">
            Submit test
          </button>
        </aside>
      </div>

      {/* Mobile bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 space-y-2 border-t border-line bg-surface p-2 lg:hidden">
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={save} className="min-h-tap rounded-lg bg-ok text-sm font-semibold text-white">Save &amp; Next</button>
          <button type="button" onClick={mark} className="min-h-tap rounded-lg bg-mark text-sm font-semibold text-white">Mark &amp; Next</button>
          <button type="button" onClick={s.clear} className="min-h-tap rounded-lg border border-line text-sm">Clear</button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <button type="button" onClick={s.prev} disabled={s.current === 0} className="min-h-tap rounded-lg border border-line text-sm disabled:opacity-40">◀ Prev</button>
          <button type="button" onClick={() => setPaletteOpen(true)} className="min-h-tap rounded-lg border border-line text-sm" aria-haspopup="dialog">Questions</button>
          <button type="button" onClick={s.next} disabled={s.current === s.flat.length - 1} className="min-h-tap rounded-lg border border-line text-sm disabled:opacity-40">Next ▶</button>
          <button type="button" onClick={() => setShowSubmit(true)} className="min-h-tap rounded-lg bg-bad text-sm font-semibold text-white">Submit</button>
        </div>
      </div>

      {/* Mobile palette drawer */}
      {paletteOpen && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/50 lg:hidden" role="dialog" aria-modal="true" aria-label="Question palette" onClick={() => setPaletteOpen(false)}>
          <div className="max-h-[80vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">{cq.section.title}</h2>
              <button className="min-h-tap px-3 underline" onClick={() => setPaletteOpen(false)}>Close</button>
            </div>
            <Palette
              items={sectionItems}
              responses={s.responses}
              current={s.current}
              onJump={(i) => {
                s.goTo(i);
                setPaletteOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {violation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-labelledby="vio-title">
          <div className="w-full max-w-md rounded-xl bg-surface p-5">
            <h2 id="vio-title" className="text-lg font-bold text-bad">Warning</h2>
            <p className="mt-2">{violation}</p>
            <button
              autoFocus
              className="mt-4 min-h-tap w-full rounded-lg bg-brand font-semibold text-white"
              onClick={async () => {
                setViolation(null);
                if (fullscreenSupported() && !document.fullscreenElement) {
                  const ok = await enterFullscreen();
                  setNeedFullscreen(!ok);
                }
              }}
            >
              I understand — continue
            </button>
          </div>
        </div>
      )}

      {showSubmit && (
        <SubmitDialog
          sections={s.paper.sections}
          flat={s.flat}
          responses={s.responses}
          busy={s.phase === "submitting"}
          onCancel={() => setShowSubmit(false)}
          onConfirm={() => void doSubmit("manual")}
        />
      )}
    </div>
  );
}

function ActionButtons(p: { onSave: () => void; onMark: () => void; onClear: () => void; onPrev: () => void; onNext: () => void; first: boolean; last: boolean }) {
  return (
    <>
      <button type="button" onClick={p.onSave} className="min-h-tap rounded-lg bg-ok px-4 font-semibold text-white">Save &amp; Next <kbd className="ml-1 text-xs opacity-80">S</kbd></button>
      <button type="button" onClick={p.onMark} className="min-h-tap rounded-lg bg-mark px-4 font-semibold text-white">Mark for Review &amp; Next <kbd className="ml-1 text-xs opacity-80">M</kbd></button>
      <button type="button" onClick={p.onClear} className="min-h-tap rounded-lg border border-line px-4">Clear Response <kbd className="ml-1 text-xs opacity-60">C</kbd></button>
      <span className="flex-1" />
      <button type="button" onClick={p.onPrev} disabled={p.first} className="min-h-tap rounded-lg border border-line px-4 disabled:opacity-40">◀ Previous</button>
      <button type="button" onClick={p.onNext} disabled={p.last} className="min-h-tap rounded-lg border border-line px-4 disabled:opacity-40">Next ▶</button>
    </>
  );
}

function Blocking({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-line bg-surface p-6 text-center" role="status">
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="text-muted">{text}</p>
        {action}
      </div>
    </main>
  );
}

function DemoResult({ score }: { score: AttemptScore }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-line bg-surface p-6">
        <h1 className="text-xl font-bold">Demo finished</h1>
        <p className="text-3xl font-bold text-brand">
          {score.total} / {score.maxMarks}
        </p>
        <p className="text-muted">
          Correct {score.counts.correct} · Wrong {score.counts.wrong} · Not attempted {score.counts.unattempted}. Correct answers: Q1 (C), Q2 (D), Q3 (C), Q4 9.
        </p>
        <p>In a real test you would now see your full report. You can repeat the demo any time.</p>
        <div className="flex gap-2">
          <button className="min-h-tap flex-1 rounded-lg bg-brand font-semibold text-white" onClick={() => location.reload()}>Try again</button>
          <Link href="/" className="flex min-h-tap flex-1 items-center justify-center rounded-lg border border-line">Back</Link>
        </div>
      </div>
    </main>
  );
}
