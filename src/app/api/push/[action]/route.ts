import { NextResponse } from "next/server";
import { z } from "zod";
import { must, notFound, readJson, route } from "@/lib/api";
import { requireApi } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Sub = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(5).max(100) }),
});

/** POST /api/push/subscribe | /api/push/unsubscribe ; GET /api/push/key */
export const POST = route(async (req: Request, { params }: { params: Promise<{ action: string }> }) => {
  const ctx = await requireApi();
  const { action } = await params;
  const db = supabaseAdmin();
  if (action === "subscribe") {
    const b = await readJson(req, Sub);
    must(
      await db.from("push_subscriptions").upsert({ user_id: ctx.userId, endpoint: b.endpoint, keys: b.keys, user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null }, { onConflict: "endpoint" }),
      "save the device",
    );
    return NextResponse.json({ ok: true });
  }
  if (action === "unsubscribe") {
    const b = await readJson(req, z.object({ endpoint: z.string().max(1000) }));
    await db.from("push_subscriptions").delete().eq("endpoint", b.endpoint).eq("user_id", ctx.userId);
    return NextResponse.json({ ok: true });
  }
  if (action === "test") {
    const { notify } = await import("@/lib/notify");
    await notify([ctx.userId], { kind: "test", title: "Notifications are working", body: "You will get test, revision and doubt reminders here.", link: "/", channels: { push: true } });
    return NextResponse.json({ ok: true });
  }
  throw notFound();
});

export const GET = route(async (_req: Request, { params }: { params: Promise<{ action: string }> }) => {
  await requireApi();
  const { action } = await params;
  if (action !== "key") throw notFound();
  return NextResponse.json({ publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null });
});
