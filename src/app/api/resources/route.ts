import { NextResponse } from "next/server";
import { z } from "zod";
import { must, readJson, route } from "@/lib/api";
import { requireApi, COACH } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { resourcesFor } from "@/lib/library";

/** GET ?chapterId=&topic= → coach-pinned resources + curated free links. */
export const GET = route(async (req: Request) => {
  await requireApi("student", ...COACH);
  const u = new URL(req.url);
  const ch = u.searchParams.get("chapterId");
  return NextResponse.json(await resourcesFor(ch && /^[0-9a-f-]{36}$/.test(ch) ? ch : null, (u.searchParams.get("topic") ?? "").slice(0, 120)));
});

const Body = z.object({
  chapterId: z.string().uuid().nullable(),
  title: z.string().trim().min(1).max(200),
  url: z.string().url().startsWith("https://"),
  source: z.string().trim().max(40).default("Other"),
  pinned: z.boolean().default(true),
});

export const POST = route(async (req: Request) => {
  await requireApi(...COACH);
  const b = await readJson(req, Body);
  return NextResponse.json(must(await supabaseAdmin().from("resources").insert({ chapter_id: b.chapterId, title: b.title, url: b.url, source: b.source, pinned: b.pinned }).select().single(), "save the resource"), { status: 201 });
});

export const DELETE = route(async (req: Request) => {
  await requireApi(...COACH);
  const id = new URL(req.url).searchParams.get("id");
  if (id) await supabaseAdmin().from("resources").delete().eq("id", id);
  return NextResponse.json({ ok: true });
});
