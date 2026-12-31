"use client";
/** One question with its answer controls: radio (single/matching), checkboxes (multi), or numeric keypad. */
import { MathText } from "@/components/math/MathText";
import type { PaperQuestion } from "@/core/paper";
import type { Answer } from "@/core/scoring";

interface Props {
  q: PaperQuestion;
  number: number;
  sectionTitle: string;
  marking: { correct: number; wrong: number };
  draft: Answer;
  onChange: (a: Answer) => void;
}

export function QuestionView({ q, number, sectionTitle, marking, draft, onChange }: Props) {
  const chosen = draft && "keys" in draft ? draft.keys : [];
  const typeLabel = { single: "Single correct", multi: "One or more correct", numerical: "Numerical value", matching: "Match the list" }[q.type];

  return (
    <article aria-labelledby="qhead" className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
        <h2 id="qhead" className="text-lg font-bold">
          Question {number}
          <span className="ml-2 text-sm font-normal text-muted">
            {sectionTitle} · {typeLabel}
          </span>
        </h2>
        <span className="text-sm text-muted" aria-label={`Marks: plus ${marking.correct}, minus ${Math.abs(marking.wrong)}`}>
          +{marking.correct} / {marking.wrong === 0 ? "0" : marking.wrong}
        </span>
      </header>

      <MathText text={q.body} className="text-lg" />
      {q.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.imageUrl} alt="Figure for this question" className="max-h-80 max-w-full rounded border border-line bg-white" loading="eager" />
      )}

      {q.type === "numerical" ? (
        <NumericPad value={draft && "value" in draft ? draft.value : ""} onChange={(v) => onChange(v === "" ? null : { value: v })} />
      ) : (
        <fieldset className="space-y-2">
          <legend className="sr-only">{q.type === "multi" ? "Choose one or more options" : "Choose one option"}</legend>
          {q.options.map((o, i) => {
            const checked = chosen.includes(o.key);
            const label = String.fromCharCode(65 + i); // on-screen letter follows display order
            return (
              <label
                key={o.key}
                className={`flex min-h-tap cursor-pointer items-start gap-3 rounded-lg border-2 p-3 transition ${checked ? "border-brand bg-brand/5" : "border-line hover:bg-bg"}`}
              >
                <input
                  type={q.type === "multi" ? "checkbox" : "radio"}
                  name={`q-${q.id}`}
                  className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--brand))]"
                  checked={checked}
                  onChange={() => {
                    if (q.type === "multi") {
                      const next = checked ? chosen.filter((k) => k !== o.key) : [...chosen, o.key];
                      onChange(next.length ? { keys: next } : null);
                    } else {
                      onChange({ keys: [o.key] });
                    }
                  }}
                />
                <span className="font-semibold">({label})</span>
                <MathText text={o.text} as="span" className="flex-1" />
              </label>
            );
          })}
        </fieldset>
      )}
    </article>
  );
}

const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ".", "-"];

/** On-screen keypad (as in the NTA interface). Typing with a keyboard also works, for accessibility. */
function NumericPad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const valid = (v: string) => /^-?\d{0,10}(\.\d{0,6})?$/.test(v);
  const press = (k: string) => {
    if (k === "-") return onChange(value.startsWith("-") ? value.slice(1) : "-" + value);
    if (k === "." && value.includes(".")) return;
    const next = value + k;
    if (valid(next)) onChange(next);
  };
  return (
    <div className="max-w-xs space-y-3">
      <label htmlFor="numeric-answer" className="block font-medium">
        Your answer
      </label>
      <input
        id="numeric-answer"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          const v = e.target.value.trim();
          if (v === "" || valid(v)) onChange(v);
        }}
        className="w-full min-h-tap rounded-lg border-2 border-line bg-surface px-3 py-2 text-right font-mono text-2xl"
        aria-describedby="numeric-help"
      />
      <p id="numeric-help" className="text-sm text-muted">
        Enter a number (decimals and negative values allowed).
      </p>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Number keypad">
        {KEYS.map((k) => (
          <button key={k} type="button" onClick={() => press(k)} className="min-h-tap rounded-lg border border-line bg-surface py-2 text-xl font-semibold hover:bg-bg" aria-label={k === "-" ? "Plus or minus" : k === "." ? "Decimal point" : k}>
            {k === "-" ? "±" : k}
          </button>
        ))}
        <button type="button" onClick={() => onChange(value.slice(0, -1))} className="col-span-2 min-h-tap rounded-lg border border-line bg-surface py-2 hover:bg-bg" aria-label="Backspace">
          ⌫ Backspace
        </button>
        <button type="button" onClick={() => onChange("")} className="min-h-tap rounded-lg border border-line bg-surface py-2 hover:bg-bg">
          Clear
        </button>
      </div>
    </div>
  );
}
