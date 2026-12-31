/**
 * Deterministic shuffling from a per-attempt seed, so a refresh or a device switch shows the
 * same order again. Scoring never depends on order (answers are saved by id and option key).
 */

/** mulberry32: tiny, fast, good enough for ordering questions. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle returning a new array. */
export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface ShufflableQuestion {
  id: string;
  type: string;
  options: { key: string; text: string }[];
}
export interface ShufflableSection<Q extends ShufflableQuestion> {
  key: string;
  questions: Q[];
}

/**
 * Shuffle questions inside each section (sections keep their order, as in NTA) and, optionally,
 * the options of single/multi questions. Matching questions keep option order because their
 * options are combinations that read in order.
 */
export function shufflePaper<Q extends ShufflableQuestion, S extends ShufflableSection<Q>>(
  sections: S[],
  seed: number,
  opts: { questions: boolean; options: boolean },
): S[] {
  const rand = seededRandom(seed);
  return sections.map((section) => {
    const questions = (opts.questions ? shuffle(section.questions, rand) : section.questions).map((q) =>
      opts.options && (q.type === "single" || q.type === "multi") ? { ...q, options: shuffle(q.options, rand) } : q,
    );
    return { ...section, questions };
  });
}
