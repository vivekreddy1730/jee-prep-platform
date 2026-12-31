/** Helpers shared by all spreadsheet importers. */

export interface RowError {
  /** Spreadsheet row number as the user sees it (header = row 1, first data row = row 2). */
  row: number;
  column: string;
  message: string;
}

export type RowResult<T> = { ok: true; value: T; warnings: string[] } | { ok: false; errors: RowError[] };

/** "Question Text " → "question_text". Lets users type headers loosely. */
export function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/** Normalise every key of a raw row and convert every value to a trimmed string. */
export function normalizeRow(raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[normalizeHeader(k)] = v === null || v === undefined ? "" : String(v).trim();
  }
  return out;
}

/** True when every cell is empty (skipped silently, like a blank spreadsheet line). */
export function isBlankRow(row: Record<string, string>): boolean {
  return Object.values(row).every((v) => v === "");
}

/** Case- and space-insensitive lookup key, e.g. for chapter names. */
export function looseKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ").replace(/&/g, "and");
}
