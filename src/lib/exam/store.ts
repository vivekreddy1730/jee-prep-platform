"use client";
/**
 * Exam state in the browser. Follows NTA behaviour:
 *  - choosing an option only changes the *draft*; it is saved by "Save & Next" or "Mark for Review & Next";
 *  - "Next"/"Previous" move without saving (the draft is discarded);
 *  - "Clear Response" removes the saved answer.
 * Every change bumps `seq`; the server only accepts snapshots with a higher seq.
 */
import { create } from "zustand";
import type { Paper, PaperQuestion, PaperSection } from "@/core/paper";
import { hasAnswer, type Answer, type QStatus } from "@/core/scoring";

export interface Entry {
  a: Answer; // saved answer
  s: QStatus;
  t: number; // seconds spent
  v: number; // visits
  o?: number; // order first seen
}

export interface FlatItem {
  qid: string;
  sectionIndex: number;
  indexInSection: number;
  number: number; // 1-based number within the whole paper
}

export type ViolationKind = "fullscreen_exit" | "tab_switch" | "blur";
export interface ViolationEvent {
  kind: ViolationKind;
  at: string;
}

export type Phase = "loading" | "ready" | "submitting" | "submitted" | "error";

interface ExamState {
  mode: "live" | "demo";
  attemptId: string;
  sessionId: string;
  paper: Paper | null;
  flat: FlatItem[];
  current: number;
  draft: Answer;
  responses: Record<string, Entry>;
  seq: number;
  syncedSeq: number;
  dirty: boolean; // time or answers changed since last successful sync
  pendingViolations: ViolationEvent[];
  violationCount: number;
  endsAt: string;
  offset: number;
  online: boolean;
  phase: Phase;
  error: string | null;
  seenCounter: number;

  init(args: {
    mode: "live" | "demo";
    attemptId: string;
    sessionId: string;
    paper: Paper;
    responses: Record<string, Entry>;
    seq: number;
    endsAt: string;
    offset: number;
    violationCount: number;
    pendingViolations?: ViolationEvent[];
    current?: number;
  }): void;
  goTo(index: number): void;
  setDraft(answer: Answer): void;
  saveAndNext(): void;
  markAndNext(): void;
  clear(): void;
  next(): void;
  prev(): void;
  tick(): void;
  addViolation(kind: ViolationKind): void;
  setPhase(phase: Phase, error?: string | null): void;
}

export function flatten(sections: PaperSection[]): FlatItem[] {
  const out: FlatItem[] = [];
  sections.forEach((s, si) =>
    s.questions.forEach((q, qi) => out.push({ qid: q.id, sectionIndex: si, indexInSection: qi, number: out.length + 1 })),
  );
  return out;
}

const emptyEntry = (): Entry => ({ a: null, s: "not_visited", t: 0, v: 0 });

export const useExam = create<ExamState>((set, get) => ({
  mode: "live",
  attemptId: "",
  sessionId: "",
  paper: null,
  flat: [],
  current: 0,
  draft: null,
  responses: {},
  seq: 0,
  syncedSeq: 0,
  dirty: false,
  pendingViolations: [],
  violationCount: 0,
  endsAt: new Date().toISOString(),
  offset: 0,
  online: true,
  phase: "loading",
  error: null,
  seenCounter: 0,

  init(a) {
    const flat = flatten(a.paper.sections);
    const seen = Object.values(a.responses).reduce((m, e) => Math.max(m, e.o ?? 0), 0);
    set({
      mode: a.mode,
      attemptId: a.attemptId,
      sessionId: a.sessionId,
      paper: a.paper,
      flat,
      responses: a.responses,
      seq: a.seq,
      syncedSeq: a.seq,
      dirty: false,
      endsAt: a.endsAt,
      offset: a.offset,
      violationCount: a.violationCount,
      pendingViolations: a.pendingViolations ?? [],
      seenCounter: seen,
      current: -1,
      phase: "ready",
      error: null,
    });
    get().goTo(Math.min(Math.max(a.current ?? 0, 0), flat.length - 1));
  },

  goTo(index) {
    const { flat, responses, seenCounter, current } = get();
    if (index < 0 || index >= flat.length || index === current) return;
    const qid = flat[index].qid;
    const prev = responses[qid] ?? emptyEntry();
    const entry: Entry = {
      ...prev,
      v: prev.v + 1,
      s: prev.s === "not_visited" ? "not_answered" : prev.s,
      o: prev.o ?? seenCounter + 1,
    };
    set({
      current: index,
      draft: entry.a,
      responses: { ...responses, [qid]: entry },
      seenCounter: prev.o ? seenCounter : seenCounter + 1,
      seq: get().seq + 1,
      dirty: true,
    });
  },

  setDraft(answer) {
    set({ draft: answer });
  },

  saveAndNext() {
    const { flat, current, responses, draft } = get();
    const qid = flat[current]?.qid;
    if (!qid) return;
    const e = responses[qid] ?? emptyEntry();
    const answered = hasAnswer(draft);
    set({
      responses: { ...responses, [qid]: { ...e, a: answered ? draft : null, s: answered ? "answered" : "not_answered" } },
      seq: get().seq + 1,
      dirty: true,
    });
    if (current < flat.length - 1) get().goTo(current + 1);
  },

  markAndNext() {
    const { flat, current, responses, draft } = get();
    const qid = flat[current]?.qid;
    if (!qid) return;
    const e = responses[qid] ?? emptyEntry();
    const answered = hasAnswer(draft);
    set({
      responses: { ...responses, [qid]: { ...e, a: answered ? draft : null, s: answered ? "answered_marked" : "marked" } },
      seq: get().seq + 1,
      dirty: true,
    });
    if (current < flat.length - 1) get().goTo(current + 1);
  },

  clear() {
    const { flat, current, responses } = get();
    const qid = flat[current]?.qid;
    if (!qid) return;
    const e = responses[qid] ?? emptyEntry();
    set({ draft: null, responses: { ...responses, [qid]: { ...e, a: null, s: "not_answered" } }, seq: get().seq + 1, dirty: true });
  },

  next() {
    const { current, flat } = get();
    if (current < flat.length - 1) get().goTo(current + 1);
  },

  prev() {
    const { current } = get();
    if (current > 0) get().goTo(current - 1);
  },

  tick() {
    const { flat, current, responses, phase } = get();
    if (phase !== "ready") return;
    const qid = flat[current]?.qid;
    if (!qid) return;
    const e = responses[qid] ?? emptyEntry();
    // Time alone does not bump seq every second; the sync loop bumps it once when dirty.
    set({ responses: { ...responses, [qid]: { ...e, t: e.t + 1 } }, dirty: true });
  },

  addViolation(kind) {
    set((s) => ({
      pendingViolations: [...s.pendingViolations, { kind, at: new Date(Date.now() + s.offset).toISOString() }],
      violationCount: s.violationCount + 1,
      dirty: true,
    }));
  },

  setPhase(phase, error = null) {
    set({ phase, error });
  },
}));

/** Current question object. */
export function currentQuestion(s: Pick<ExamState, "paper" | "flat" | "current">): { q: PaperQuestion; section: PaperSection; item: FlatItem } | null {
  const item = s.flat[s.current];
  if (!item || !s.paper) return null;
  const section = s.paper.sections[item.sectionIndex];
  return { q: section.questions[item.indexInSection], section, item };
}

// ----------------------------------------------------------------------------- local backup

const key = (attemptId: string) => `attempt:${attemptId}`;

export interface LocalBackup {
  seq: number;
  responses: Record<string, Entry>;
  pendingViolations: ViolationEvent[];
  current: number;
  savedAt: number;
}

export function readBackup(attemptId: string): LocalBackup | null {
  try {
    const raw = localStorage.getItem(key(attemptId));
    return raw ? (JSON.parse(raw) as LocalBackup) : null;
  } catch {
    return null;
  }
}

export function writeBackup(attemptId: string, b: LocalBackup) {
  try {
    localStorage.setItem(key(attemptId), JSON.stringify(b));
  } catch {
    // Storage full or blocked (private mode): the server copy still exists.
  }
}

export function clearBackup(attemptId: string) {
  try {
    localStorage.removeItem(key(attemptId));
  } catch {
    /* ignore */
  }
}
