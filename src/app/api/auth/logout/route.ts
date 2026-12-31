import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";
import { SESSION_COOKIE } from "@/lib/auth/guard";
import { isDemoMode } from "@/lib/demo-mode";
import { deleteDemoGuest } from "@/lib/demo-guest";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const POST = route(async () => {
  const supabase = await supabaseServer();
  let guestId: string | null = null;
  if (isDemoMode()) {
    const { data } = await supabase.auth.getClaims();
    guestId = (data?.claims?.sub as string | undefined) ?? null;
  }
  await supabase.auth.signOut({ scope: "local" });
  if (guestId) await deleteDemoGuest(supabaseAdmin(), guestId).catch(() => false);
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
});
