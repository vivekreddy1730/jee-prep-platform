import { describe, expect, it } from "vitest";
import { clockOffset, crossedWarnings, formatRemaining, remainingMs } from "@/core/timer";
import { seededRandom, shuffle, shufflePaper } from "@/core/shuffle";

describe("timer", () => {
  it("computes the clock offset from the round-trip midpoint", () => {
    // Client clock is 5 s behind the server; request took 200 ms.
    const offset = clockOffset(new Date(10_000 + 100 + 5_000).toISOString(), 10_000, 10_200);
    expect(offset).toBe(5_000);
  });

  it("remaining time uses the server clock, not the client clock", () => {
    const endsAt = new Date(100_000).toISOString();
    expect(remainingMs(endsAt, 5_000, 90_000)).toBe(5_000); // server now = 95 s
    expect(remainingMs(endsAt, 0, 200_000)).toBe(0); // never negative
  });

  it("formats hours, minutes and seconds", () => {
    expect(formatRemaining(3 * 3600_000)).toBe("3:00:00");
    expect(formatRemaining(65_000)).toBe("01:05");
    expect(formatRemaining(400)).toBe("00:01"); // rounds up so 0 shows only at the very end
  });

  it("detects crossed warnings, including jumps after the tab slept", () => {
    expect(crossedWarnings(10 * 60_000 + 1_000, 10 * 60_000 - 1_000)).toEqual([10]);
    expect(crossedWarnings(31 * 60_000, 4 * 60_000)).toEqual([30, 10, 5]);
    expect(crossedWarnings(20 * 60_000, 19 * 60_000)).toEqual([]);
  });
});

describe("shuffle", () => {
  it("is deterministic for a seed", () => {
    const a = shuffle([1, 2, 3, 4, 5, 6, 7, 8], seededRandom(42));
    const b = shuffle([1, 2, 3, 4, 5, 6, 7, 8], seededRandom(42));
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("different seeds give different orders", () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffle(items, seededRandom(1))).not.toEqual(shuffle(items, seededRandom(2)));
  });

  it("shuffles inside sections, keeps section order, and leaves matching options alone", () => {
    const opts = ["A", "B", "C", "D"].map((key) => ({ key, text: key }));
    const sections = [
      { key: "S1", questions: Array.from({ length: 10 }, (_, i) => ({ id: `q${i}`, type: "single", options: opts })) },
      { key: "S2", questions: [{ id: "m", type: "matching", options: opts }] },
    ];
    const out = shufflePaper(sections, 7, { questions: true, options: true });
    expect(out.map((s) => s.key)).toEqual(["S1", "S2"]);
    expect(out[0].questions.map((q) => q.id).sort()).toEqual(sections[0].questions.map((q) => q.id).sort());
    expect(out[1].questions[0].options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    expect(shufflePaper(sections, 7, { questions: false, options: false })).toEqual(sections);
  });
});
