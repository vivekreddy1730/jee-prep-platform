import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi, COACH } from "@/lib/auth/guard";
import { deleteLibraryItem, openLibraryItem } from "@/lib/library";

/** Signed link to view the file (1 hour). Opening it as the student clears the "New" badge. */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student", ...COACH);
  return NextResponse.json(await openLibraryItem((await params).id, ctx.profile.role === "student"));
});

export const DELETE = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await requireApi(...COACH);
  await deleteLibraryItem((await params).id);
  return NextResponse.json({ ok: true });
});
