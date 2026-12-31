/**
 * Rule-based test generator (pure). For each section: pick `count` published questions of the right
 * subject and type, following a chapter mix and a difficulty split, preferring questions used least
 * (and not used in the last N days). Deterministic for a given seed. Never picks a question twice.
 */
import { seededRandom, shuffle } from "../shuffle";

export type Difficulty = "easy" | "medium" | "hard";

export interface PoolQuestion {
  id: string;
  subject: string;
  type: string;
  chapterId: string | null;
  difficulty: Difficulty;
  usedCount: number;
  lastUsedAt: string | null; // ISO date of the last test that used it
}

export interface SectionRule {
  sectionKey: string;
  subject: string;
  type: string;
  count: number;
  /** Percent per chapter (need not add to 100; it is normalised). Empty = any chapter of the subject. */
  chapterMix?: { chapterId: string; percent: number }[];
  /** Percent per difficulty (normalised). Default 30 / 50 / 20. */
  difficulty?: Partial<Record<Difficulty, number>>;
  /** Skip questions used in a test within this many days. */
  excludeUsedWithinDays?: number;
}

export interface SectionPick {
  sectionKey: string;
  questionIds: string[];
  shortfall: number;
  notes: string[];
  breakdown: { chapterId: string | null; difficulty: Difficulty; count: number }[];
}

const DEFAULT_SPLIT: Record<Difficulty, number> = { easy: 30, medium: 50, hard: 20 };
const DIFFS: Difficulty[] = ["easy", "medium", "hard"];

/** Largest-remainder rounding so the parts add up to `total`. */
export function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (!sum || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (Math.max(0, w) / sum) * total);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i]++;
  return out;
}

export function generateSection(rule: SectionRule, pool: PoolQuestion[], taken: Set<string>, today: string, seed: number): SectionPick {
  const notes: string[] = [];
  const cutoff = rule.excludeUsedWithinDays ? new Date(Date.parse(today + "T00:00:00Z") - rule.excludeUsedWithinDays * 86_400_000).toISOString() : null;
  const rand = seededRandom(seed);
  const eligibleAll = pool.filter((q) => q.subject === rule.subject && q.type === rule.type && !taken.has(q.id));
  const eligible = eligibleAll.filter((q) => !cutoff || !q.lastUsedAt || q.lastUsedAt < cutoff);
  if (cutoff && eligible.length < eligibleAll.length) notes.push(`${eligibleAll.length - eligible.length} question(s) skipped: used in the last ${rule.excludeUsedWithinDays} days.`);

  // Least used first, random among equals (stable for the seed).
  const ranked = shuffle(eligible, rand).sort((a, b) => a.usedCount - b.usedCount || (a.lastUsedAt ?? "").localeCompare(b.lastUsedAt ?? ""));

  const mix = (rule.chapterMix ?? []).filter((m) => m.percent > 0);
  const chapterTargets = mix.length ? apportion(rule.count, mix.map((m) => m.percent)).map((n, i) => ({ chapterId: mix[i].chapterId as string | null, n })) : [{ chapterId: null as string | null, n: rule.count }];
  const split = { ...DEFAULT_SPLIT, ...(rule.difficulty ?? {}) };

  const chosen: PoolQuestion[] = [];
  const chosenIds = new Set<string>();
  const take = (pred: (q: PoolQuestion) => boolean, n: number) => {
    let got = 0;
    for (const q of ranked) {
      if (got >= n) break;
      if (chosenIds.has(q.id) || !pred(q)) continue;
      chosen.push(q);
      chosenIds.add(q.id);
      got++;
    }
    return got;
  };

  for (const t of chapterTargets) {
    if (!t.n) continue;
    const inChapter = (q: PoolQuestion) => t.chapterId === null || q.chapterId === t.chapterId;
    const perDiff = apportion(t.n, DIFFS.map((d) => split[d]));
    let missing = 0;
    DIFFS.forEach((d, i) => {
      missing += perDiff[i] - take((q) => inChapter(q) && q.difficulty === d, perDiff[i]);
    });
    if (missing) {
      const got = take(inChapter, missing); // same chapter, any difficulty
      if (got < missing) notes.push(`Not enough questions in a chosen chapter: ${missing - got} filled from other chapters.`);
      else notes.push(`Difficulty split adjusted: ${missing} question(s) taken at another difficulty.`);
    }
  }
  // Anything still missing: any eligible question of the subject/type.
  const stillMissing = rule.count - chosen.length;
  if (stillMissing > 0) take(() => true, stillMissing);
  const shortfall = rule.count - chosen.length;
  if (shortfall > 0) notes.push(`Only ${chosen.length} of ${rule.count} questions available (${rule.subject}, ${rule.type}). Add or publish more questions.`);

  const breakdown = new Map<string, { chapterId: string | null; difficulty: Difficulty; count: number }>();
  for (const q of chosen) {
    const k = `${q.chapterId}|${q.difficulty}`;
    const b = breakdown.get(k) ?? { chapterId: q.chapterId, difficulty: q.difficulty, count: 0 };
    b.count++;
    breakdown.set(k, b);
  }
  for (const q of chosen) taken.add(q.id);
  return { sectionKey: rule.sectionKey, questionIds: chosen.map((q) => q.id), shortfall, notes: [...new Set(notes)], breakdown: [...breakdown.values()] };
}

export function generateTest(rules: SectionRule[], pool: PoolQuestion[], today: string, seed = 1): SectionPick[] {
  const taken = new Set<string>();
  return rules.map((r, i) => generateSection(r, pool, taken, today, seed + i * 7919));
}
