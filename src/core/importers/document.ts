/**
 * Word / PDF / OCR text → draft questions (pure). Handles the layouts JEE papers and notes usually use:
 *   1. / Q1. / Q.1 / Question 1:      question start (numbers must run in order; restart at 1 per subject)
 *   (A) … (D),  A. / A),  (1) … (4)    options, one per line or all on one line
 *   Ans: B · Answer: (A, C) · Ans. 2.5 · Correct answer: 2.4-2.6
 *   Solution: / Sol. / Explanation:    solution until the next question
 *   PHYSICS / CHEMISTRY / MATHEMATICS  subject headings;  "Section B" / "numerical" → numerical hint
 *   ANSWER KEY  1. (B)  2. (C) …       answer-key table anywhere after the questions
 * Faculty always review the drafts; nothing is published automatically.
 */
import type { AnswerKey } from "../scoring";

export interface ParsedQuestion {
  number: number;
  subject: string | null; // PHY | CHE | MAT from headings
  body: string;
  options: { key: "A" | "B" | "C" | "D"; text: string }[];
  answer: AnswerKey | null;
  type: "single" | "multi" | "numerical";
  solution: string | null;
  warnings: string[];
}

const SUBJECT_HEAD = /^\s*(?:part\s*[-–:]?\s*[a-c1-3]\s*[-–:]?\s*)?(physics|chemistry|mathematics|maths|math)\b[\s:.\-–]*(?:section\s*[-–]?\s*[ab12])?\s*$/i;
const SECTION_B = /^\s*(?:section\s*[-–:]?\s*(?:b|2|ii)\b|.*\bnumerical\s+(?:value|answer|type)\b|integer\s+type)/i;
const SECTION_A = /^\s*section\s*[-–:]?\s*(?:a|1|i)\b/i;
const KEY_HEAD = /^\s*(?:answer\s*key|answers?\s*(?:sheet|key)?|key\s*answers?)\s*[:\-–]?\s*$/i;
const Q_START = /^\s*(?:(?:Q(?:uestion)?|Que)\s*[.:]?\s*(\d{1,3})\s*[.):\-]?|(\d{1,3})\s*[.)]|(\d{1,3})\s*:)\s*(.*)$/i;
const OPT_LINE = /^\s*(?:\(\s*([A-Da-d1-4])\s*\)|([A-Da-d])\s*[.)]|\[\s*([A-Da-d])\s*\])\s+(.*)$/;
const ANS_LINE = /^\s*(?:ans(?:wer)?s?|correct\s*(?:answer|option)|key)\s*[.:\-–)]*\s*(.+?)\s*$/i;
const SOL_LINE = /^\s*(?:sol(?:ution)?|explanation|hint|exp)\s*[.:\-–]+\s*(.*)$/i;

const NUM_TO_KEY: Record<string, "A" | "B" | "C" | "D"> = { "1": "A", "2": "B", "3": "C", "4": "D" };

function subjectOf(word: string): string {
  const w = word.toLowerCase();
  return w.startsWith("phy") ? "PHY" : w.startsWith("chem") ? "CHE" : "MAT";
}

/** "(A, C)" / "A and C" / "B" / "2.5" / "2.4 - 2.6" / "(3)" → key. `hasOptions` decides whether 1–4 mean A–D. */
export function parseAnswer(raw: string, hasOptions: boolean): AnswerKey | null {
  const s = raw.replace(/[()[\]{}]/g, " ").replace(/\b(option|options|and|&)\b/gi, ",").trim();
  if (!s) return null;
  if (hasOptions) {
    const letters = s.match(/^[A-Da-d](\s*[,/ ]\s*[A-Da-d])*\s*\.?$/) ? s.match(/[A-Da-d]/g)! : null;
    if (letters) return { keys: [...new Set(letters.map((l) => l.toUpperCase()))].sort() };
    const nums = s.match(/^[1-4](\s*[,/ ]\s*[1-4])*\s*\.?$/) ? s.match(/[1-4]/g)! : null;
    if (nums) return { keys: [...new Set(nums.map((n) => NUM_TO_KEY[n]))].sort() };
    return null;
  }
  const range = s.match(/^([-+]?\d*\.?\d+)\s*(?:-|–|to)\s*([-+]?\d*\.?\d+)$/);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a <= b) return { min: a, max: b };
  }
  const n = s.match(/^[-+]?\d*\.?\d+/);
  if (n && Number.isFinite(Number(n[0]))) return { value: Number(n[0]) };
  return null;
}

/** Answer keys like "1. (B)  2-C  3 (A,D)  4: 2.5" → number → raw answer text. */
export function parseKeyTable(lines: string[]): Map<number, string> {
  const out = new Map<number, string>();
  const re = /(\d{1,3})\s*[.):\-–]?\s*\(?\s*([A-Da-d](?:\s*,\s*[A-Da-d])*|[-+]?\d*\.?\d+(?:\s*(?:-|to)\s*[-+]?\d*\.?\d+)?)\s*\)?/g;
  for (const line of lines) for (const m of line.matchAll(re)) if (!out.has(Number(m[1]))) out.set(Number(m[1]), m[2]);
  return out;
}

/** Split "(A) 2 J (B) 10 J (C) 6 J (D) 26 J" into options. Returns null when the line is not an inline option list. */
export function splitInlineOptions(line: string): { key: "A" | "B" | "C" | "D"; text: string }[] | null {
  const marks = [...line.matchAll(/\(\s*([A-Da-d1-4])\s*\)/g)];
  if (marks.length < 2) return null;
  const keys = marks.map((m) => (/[1-4]/.test(m[1]) ? NUM_TO_KEY[m[1]] : m[1].toUpperCase()));
  const expected = ["A", "B", "C", "D"].slice(0, keys.length);
  if (keys.join("") !== expected.join("")) return null;
  if (line.slice(0, marks[0].index).trim()) return null; // text before the first option: not an option line
  return marks.map((m, i) => ({
    key: keys[i] as "A" | "B" | "C" | "D",
    text: line.slice(m.index! + m[0].length, i + 1 < marks.length ? marks[i + 1].index : undefined).trim(),
  }));
}

export function parseDocument(text: string): { questions: ParsedQuestion[]; warnings: string[] } {
  const lines = text
    .replace(/\r/g, "")
    .replace(/[  -​]/g, " ")
    .replace(/[–—]/g, "-")
    .split("\n")
    .map((l) => l.replace(/\s+$/g, ""));

  // 1. Pull out an answer-key block (from its heading to the end, or until a long prose line).
  let keyTable = new Map<number, string>();
  const keyStart = lines.findIndex((l) => KEY_HEAD.test(l));
  let body = lines;
  if (keyStart >= 0) {
    const block: string[] = [];
    let end = keyStart + 1;
    for (; end < lines.length; end++) {
      const l = lines[end].trim();
      if (!l) continue;
      if (SUBJECT_HEAD.test(l)) {
        block.push("§");
        continue;
      }
      if (!/\d/.test(l) || l.length > 200) break;
      block.push(l);
    }
    // Keys restart at 1 per subject in many papers; keep the first run (common single-subject case).
    keyTable = parseKeyTable(block.filter((b) => b !== "§"));
    body = [...lines.slice(0, keyStart), ...lines.slice(end)];
  }

  const questions: ParsedQuestion[] = [];
  const warnings: string[] = [];
  let subject: string | null = null;
  let numericalHint = false;
  let cur: (ParsedQuestion & { mode: "body" | "option" | "solution"; numericalHint: boolean; rawAnswer: string | null }) | null = null;
  let last = 0;

  const finish = () => {
    if (!cur) return;
    const q = cur;
    q.body = q.body.trim();
    q.options = q.options.map((o) => ({ ...o, text: o.text.trim() }));
    q.solution = q.solution?.trim() || null;
    const hasOptions = q.options.length > 0;
    const raw = q.rawAnswer ?? keyTable.get(q.number) ?? null;
    q.answer = raw ? parseAnswer(raw, hasOptions) : null;
    if (raw && !q.answer) q.warnings.push(`Could not read the answer "${raw}".`);
    if (!raw) q.warnings.push("No answer found. Add it before publishing.");
    if (hasOptions && q.options.length !== 4) q.warnings.push(`Found ${q.options.length} options (4 needed).`);
    q.type = !hasOptions ? "numerical" : q.answer && "keys" in q.answer && q.answer.keys.length > 1 ? "multi" : "single";
    if (!hasOptions && !q.numericalHint && q.answer && "keys" in q.answer) q.warnings.push("Answer is a letter but no options were found.");
    if (!q.body) q.warnings.push("Question text is empty.");
    const { mode: _m, numericalHint: _n, rawAnswer: _r, ...clean } = q;
    questions.push(clean);
    cur = null;
  };

  for (const rawLine of body) {
    const line = rawLine.trim();
    if (!line) {
      if (cur?.mode === "body" && cur.body) cur.body += "\n";
      continue;
    }
    const sh = line.match(SUBJECT_HEAD);
    if (sh) {
      finish();
      subject = subjectOf(sh[1]);
      numericalHint = SECTION_B.test(line);
      last = 0;
      continue;
    }
    if (SECTION_B.test(line) && line.length < 80) {
      finish();
      numericalHint = true;
      continue;
    }
    if (SECTION_A.test(line) && line.length < 60) {
      finish();
      numericalHint = false;
      continue;
    }

    const qm = line.match(Q_START);
    const qNum = qm ? Number(qm[1] ?? qm[2] ?? qm[3]) : NaN;
    // A numbered line is a new question only when the numbering continues (or restarts at 1),
    // and it is not just an option "(1) …" inside a question.
    const looksLikeOption = /^\s*\(\s*[1-4]\s*\)/.test(line) && cur !== null && cur.mode !== "solution" && cur.options.length < 4;
    if (qm && !looksLikeOption && (qNum === last + 1 || (qNum === 1 && last > 0) || (last === 0 && qNum >= 1 && qNum <= 3))) {
      finish();
      cur = { number: qNum, subject, body: qm[4] ?? "", options: [], answer: null, type: "single", solution: null, warnings: [], mode: "body", numericalHint, rawAnswer: null };
      last = qNum;
      // Options may follow on the same line: "1. Find x (A) 1 (B) 2 (C) 3 (D) 4"
      const firstOpt = cur.body.search(/\(\s*[Aa1]\s*\)/);
      if (firstOpt > 0) {
        const inline = splitInlineOptions(cur.body.slice(firstOpt));
        if (inline && inline.length >= 2) {
          cur.body = cur.body.slice(0, firstOpt);
          cur.options = inline;
          cur.mode = "option";
        }
      }
      continue;
    }
    if (!cur) continue; // preface text before the first question

    const am = line.match(ANS_LINE);
    if (am && line.length < 80) {
      cur.rawAnswer = am[1];
      continue;
    }
    const sm = line.match(SOL_LINE);
    if (sm) {
      cur.mode = "solution";
      cur.solution = (cur.solution ? cur.solution + "\n" : "") + sm[1];
      continue;
    }
    if (cur.mode === "solution") {
      cur.solution += "\n" + line;
      continue;
    }
    const inline = splitInlineOptions(line);
    if (inline) {
      for (const o of inline) if (!cur.options.some((x) => x.key === o.key)) cur.options.push(o);
      cur.mode = "option";
      continue;
    }
    const om = line.match(OPT_LINE);
    if (om) {
      const k = (om[1] ?? om[2] ?? om[3]).toUpperCase();
      const key = (NUM_TO_KEY[k] ?? k) as "A" | "B" | "C" | "D";
      const expected = "ABCD"[cur.options.length];
      if (key === expected) {
        cur.options.push({ key, text: om[4] });
        cur.mode = "option";
        continue;
      }
    }
    if (cur.mode === "option" && cur.options.length) cur.options[cur.options.length - 1].text += " " + line;
    else cur.body += (cur.body && !cur.body.endsWith("\n") ? " " : "") + line;
  }
  finish();

  if (!questions.length) warnings.push("No numbered questions found. Questions should start with 1. or Q1.");
  if (keyStart >= 0 && keyTable.size && keyTable.size < questions.length) warnings.push(`The answer key has ${keyTable.size} answers for ${questions.length} questions.`);
  return { questions, warnings };
}
