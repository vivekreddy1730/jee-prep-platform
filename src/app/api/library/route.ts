import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi, COACH } from "@/lib/auth/guard";
import { addLibraryItem, listLibrary } from "@/lib/library";
import { notify } from "@/lib/notify";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const GET = route(async (req: Request) => {
  await requireApi("student", ...COACH);
  const u = new URL(req.url);
  return NextResponse.json(await listLibrary({ category: u.searchParams.get("category") ?? undefined, q: u.searchParams.get("q") ?? undefined }));
});

/** Coach: multipart category, title, description, file OR url. */
export const POST = route(async (req: Request) => {
  await requireApi(...COACH);
  const form = await req.formData();
  const file = form.get("file");
  const row = (await addLibraryItem({
    category: String(form.get("category") ?? ""),
    title: String(form.get("title") ?? ""),
    description: String(form.get("description") ?? ""),
    file: file instanceof File ? file : null,
    url: (form.get("url") as string) || null,
  })) as { id: string };
  const { data: students } = await supabaseAdmin().from("profiles").select("id").eq("role", "student").eq("is_active", true);
  const ids = (students ?? []).map((s) => s.id);
  if (ids.length) await notify(ids, { kind: "library", title: `New in Library: ${String(form.get("title") ?? "")}`, link: "/library", channels: { push: true } });
  return NextResponse.json(row, { status: 201 });
});
