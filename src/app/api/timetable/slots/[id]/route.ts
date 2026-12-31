import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { deletePersonalSlot } from "@/lib/trackers";

/** Remove one of the student's own slots (e.g. an accepted revision). Batch slots cannot be removed by students. */
export const DELETE = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApi("student");
  const { id } = await params;
  await deletePersonalSlot(ctx.userId, id);
  return NextResponse.json({ ok: true });
});
