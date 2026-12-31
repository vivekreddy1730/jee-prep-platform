/**
 * Renders text that mixes plain words and LaTeX:  "Find $x$ if $$x^2 = 4$$".
 * Plain text is HTML-escaped (no injection); maths is rendered by KaTeX with MathML output,
 * which screen readers can read. Works on the server and in the browser.
 */
import katex from "katex";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function renderMath(tex: string, display: boolean): string {
  return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "htmlAndMathml", strict: "ignore", trust: false });
}

/** Split on $$...$$ first, then $...$. A backslash-escaped \$ stays a dollar sign. */
export function renderMixed(input: string): string {
  const parts: string[] = [];
  const re = /(\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)[^$\n]+?(?<!\\)\$)/g;
  let last = 0;
  for (const m of input.matchAll(re)) {
    const idx = m.index ?? 0;
    parts.push(escapeHtml(input.slice(last, idx)).replace(/\\\$/g, "$").replace(/\n/g, "<br/>"));
    const raw = m[0];
    parts.push(raw.startsWith("$$") ? renderMath(raw.slice(2, -2), true) : renderMath(raw.slice(1, -1), false));
    last = idx + raw.length;
  }
  parts.push(escapeHtml(input.slice(last)).replace(/\\\$/g, "$").replace(/\n/g, "<br/>"));
  return parts.join("");
}

export function MathText({ text, className = "", as: Tag = "div" }: { text: string; className?: string; as?: "div" | "span" }) {
  return <Tag className={`qtext ${className}`} dangerouslySetInnerHTML={{ __html: renderMixed(text) }} />;
}
