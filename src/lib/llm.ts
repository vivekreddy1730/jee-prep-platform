import "server-only";
import { isDemoMode } from "@/lib/demo-mode";
/**
 * Free LLMs, called only from the server (keys never reach the browser):
 *   1. Gemini free tier   (GEMINI_API_KEY; model GEMINI_MODEL, default gemini-2.0-flash)
 *   2. Groq free tier     (GROQ_API_KEY;   model GROQ_MODEL,   default llama-3.3-70b-versatile)  ← fallback
 *   3. Local Ollama       (OLLAMA_URL;     model OLLAMA_MODEL, default llama3.1)                  ← optional
 * Requests run one at a time (a small queue) with back-off on rate limits (HTTP 429).
 * Older env names LLM_PROVIDER / LLM_API_KEY / LLM_MODEL still work.
 */
export type Provider = "gemini" | "groq" | "ollama";

function providers(): Provider[] {
  // Hard shutoff in public demo mode or when AI_ENABLED=false: zero external AI cost even if keys are present.
  if (isDemoMode() || process.env.AI_ENABLED === "false") return [];
  const out: Provider[] = [];
  const legacy = (process.env.LLM_PROVIDER || "").toLowerCase();
  if (process.env.GEMINI_API_KEY || (legacy === "gemini" && process.env.LLM_API_KEY)) out.push("gemini");
  if (process.env.GROQ_API_KEY || (legacy === "groq" && process.env.LLM_API_KEY)) out.push("groq");
  if (process.env.OLLAMA_URL && (legacy === "ollama" || process.env.OLLAMA_MODEL)) out.push("ollama");
  return out;
}

export function llmEnabled(): boolean {
  return providers().length > 0;
}

export function llmStatus(): { enabled: boolean; providers: Provider[] } {
  return { enabled: llmEnabled(), providers: providers() };
}

class RateLimited extends Error {}

async function callOnce(p: Provider, prompt: string, system: string): Promise<string> {
  const signal = AbortSignal.timeout(60_000);
  if (p === "gemini") {
    const key = process.env.GEMINI_API_KEY || process.env.LLM_API_KEY || "";
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
      }),
      signal,
    });
    // 503 = model temporarily overloaded; retry with the same backoff as a rate limit.
    if (res.status === 429 || res.status === 503) throw new RateLimited(`gemini ${res.status === 429 ? "rate limited" : "overloaded"}`);
    if (!res.ok) throw new Error(`gemini ${res.status} ${(await res.text()).slice(0, 200)}`);
    const j = await res.json();
    return j?.candidates?.[0]?.content?.parts?.map((x: { text?: string }) => x.text ?? "").join("") ?? "";
  }
  if (p === "groq") {
    const key = process.env.GROQ_API_KEY || process.env.LLM_API_KEY || "";
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || process.env.LLM_MODEL || "llama-3.3-70b-versatile",
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
      signal,
    });
    if (res.status === 429) throw new RateLimited("groq rate limited");
    if (!res.ok) throw new Error(`groq ${res.status} ${(await res.text()).slice(0, 200)}`);
    const j = await res.json();
    return j?.choices?.[0]?.message?.content ?? "";
  }
  const res = await fetch(`${(process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/$/, "")}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.OLLAMA_MODEL || process.env.LLM_MODEL || "llama3.1", system, prompt, format: "json", stream: false, options: { temperature: 0.4 } }),
    signal,
  });
  if (!res.ok) throw new Error(`ollama ${res.status}`);
  return (await res.json())?.response ?? "";
}

// One request at a time across the whole server process (free tiers allow few requests per minute).
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

function extractJson(raw: string): unknown {
  const start = raw.search(/[[{]/);
  const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
  if (start < 0 || end < start) throw new Error("no JSON in the model's answer");
  return JSON.parse(raw.slice(start, end + 1));
}

/**
 * Ask for JSON and validate it. Tries each provider in order; on a validation failure retries once
 * (with the error message) before moving to the next provider.
 */
export async function generateJson<T>(prompt: string, system: string, validate: (v: unknown) => T): Promise<{ value: T; provider: Provider }> {
  const list = providers();
  if (!list.length) throw new Error("AI_NOT_CONFIGURED");
  let lastError: unknown = null;
  for (const p of list) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const extra = attempt && lastError ? `\n\nYour previous answer was rejected: ${String((lastError as Error).message).slice(0, 300)}. Return valid JSON only.` : "";
        const raw = await enqueue(async () => {
          for (let backoff = 0; ; backoff++) {
            try {
              return await callOnce(p, prompt + extra, system);
            } catch (e) {
              if (e instanceof RateLimited && backoff < 2) {
                await new Promise((r) => setTimeout(r, 4000 * (backoff + 1)));
                continue;
              }
              throw e;
            }
          }
        });
        return { value: validate(extractJson(raw)), provider: p };
      } catch (e) {
        lastError = e;
        console.error(`llm ${p} attempt ${attempt + 1} failed:`, (e as Error).message);
        if (e instanceof RateLimited) break; // try the next provider
      }
    }
  }
  throw new Error(`AI_FAILED: ${String((lastError as Error)?.message ?? lastError).slice(0, 200)}`);
}

// ---------------------------------------------------------------------------- tagging (used by the Word/PDF importer)

export interface LlmTag {
  index: number;
  chapter: string | null;
  topic: string | null;
  difficulty: "easy" | "medium" | "hard" | null;
}

/** Chapter/topic tagging in batches of 10. Any failure returns nulls (the keyword tagger is used instead). */
export async function llmTag(questions: string[], syllabus: string): Promise<(LlmTag | null)[]> {
  const out: (LlmTag | null)[] = questions.map(() => null);
  for (let i = 0; i < questions.length; i += 10) {
    const batch = questions.slice(i, i + 10);
    try {
      const { value } = await generateJson(
        `Syllabus (use these exact chapter names):\n${syllabus}\n\nFor each question return {"tags":[{"index":0,"chapter":"...","topic":"..." or null,"difficulty":"easy"|"medium"|"hard"}]}.\n${batch.map((q, k) => `[${k}] ${q.slice(0, 700)}`).join("\n")}`,
        "You tag JEE questions with the syllabus chapter and topic. Answer with JSON only. Use null when unsure.",
        (v) => {
          const tags = (v as { tags?: LlmTag[] }).tags;
          if (!Array.isArray(tags)) throw new Error("tags array missing");
          return tags;
        },
      );
      for (const t of value) if (t.index >= 0 && t.index < batch.length) out[i + t.index] = t;
    } catch (e) {
      console.error("llm tagging failed", (e as Error).message);
      break;
    }
  }
  return out;
}
