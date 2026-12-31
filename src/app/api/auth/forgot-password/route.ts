/** Password reset request (Supabase Auth) when AUTH_MODE=multiuser. Always returns 200 to prevent account enumeration. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, clientIp, readJson, route } from "@/lib/api";
import { rateLimit } from "@/lib/audit";
import { isMultiUserAuth } from "@/lib/auth/mode";
import { isDemoMode } from "@/lib/demo-mode";
import { supabaseServer } from "@/lib/supabase/server";

const Body = z.object({ email: z.string().trim().email().max(160) });

export const POST = route(async (req: Request) => {
  if (isDemoMode()) {
    throw new ApiError(403, "DEMO_READ_ONLY", "Password reset is disabled in the public demo.");
  }
  if (!isMultiUserAuth()) {
    throw new ApiError(403, "RESET_DISABLED", "Password reset is managed by the administrator on this instance.");
  }
  const ip = clientIp(req);
  if (!(await rateLimit(`reset:ip:${ip}`, 10, 600, { failClosed: true }))) {
    throw new ApiError(429, "RATE_LIMITED", "Too many requests. Please wait 10 minutes.");
  }
  const { email } = await readJson(req, Body);
  const supabase = await supabaseServer();
  const redirectTo = `${(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "")}/login`;
  await supabase.auth.resetPasswordForEmail(email.toLowerCase(), { redirectTo }).catch(() => undefined);
  return NextResponse.json({ ok: true, message: "If an account exists for that email, a reset link has been sent." });
});
