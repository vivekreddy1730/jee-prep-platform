import "server-only";
/** Installs the built-in exam patterns once (idempotent), so presets have a single source: core/marking/presets.ts. */
import { supabaseAdmin } from "@/lib/supabase/admin";
import { PRESETS } from "@/core/marking/presets";

let installed = false;

export async function ensurePresets() {
  if (installed) return;
  const rows = PRESETS.map((p) => ({ name: p.scheme.name, exam_family: p.examFamily, marking_scheme: p.scheme, is_preset: true }));
  const { error } = await supabaseAdmin().from("exam_patterns").upsert(rows, { onConflict: "name", ignoreDuplicates: true });
  if (error) console.error("could not install presets", error);
  else installed = true;
}
