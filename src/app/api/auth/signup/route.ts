/**
 * Student self-service signup (email + password) when AUTH_MODE=multiuser.
 * - Email verification is REQUIRED by default (sends confirmation email via Supabase Auth).
 *   Only auto-confirms when REQUIRE_EMAIL_CONFIRM="false" is explicitly set.
 * - Always creates role = 'student' — users can never self-assign teacher/admin roles.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, clientIp, readJson, route } from "@/lib/api";
import { rateLimit, audit } from "@/lib/audit";
import { isMultiUserAuth } from "@/lib/auth/mode";
import { isDemoMode } from "@/lib/demo-mode";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

const Body = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(200),
});

export const POST = route(async (req: Request) => {
  if (isDemoMode()) {
    throw new ApiError(403, "DEMO_READ_ONLY", "Signup is disabled in the public demo.");
  }
  if (!isMultiUserAuth()) {
    throw new ApiError(403, "SIGNUP_DISABLED", "Public signup is not enabled on this instance.");
  }
  const ip = clientIp(req);
  if (!(await rateLimit(`signup:ip:${ip}`, 10, 600, { failClosed: true }))) {
    throw new ApiError(429, "RATE_LIMITED", "Too many signup attempts. Please wait 10 minutes.");
  }
  const { fullName, email, password } = await readJson(req, Body);
  const normalizedEmail = email.toLowerCase();
  const requireConfirm = process.env.REQUIRE_EMAIL_CONFIRM !== "false";
  const db = supabaseAdmin();
  let uid = "";

  if (requireConfirm) {
    // Use Admin API with email_confirm: false to create user even when public signup is disabled in GoTrue,
    // then generate & send the real confirmation email via Supabase Auth invite/resend.
    const created = await db.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: false,
      user_metadata: { full_name: fullName },
    });
    if (created.error || !created.data.user) {
      const msg = created.error?.message?.toLowerCase() ?? "";
      if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
        throw new ApiError(409, "EMAIL_EXISTS", "An account with this email already exists.");
      }
      throw new ApiError(400, "SIGNUP_FAILED", created.error?.message ?? "Could not create account.");
    }
    uid = created.data.user.id;
    const supabase = await supabaseServer();
    const redirectTo = `${(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "")}/login?verified=1`;
    await supabase.auth.resend({ type: "signup", email: normalizedEmail, options: { emailRedirectTo: redirectTo } }).catch(() => undefined);
  } else {
    const created = await db.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (created.error || !created.data.user) {
      const msg = created.error?.message?.toLowerCase() ?? "";
      if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
        throw new ApiError(409, "EMAIL_EXISTS", "An account with this email already exists.");
      }
      throw new ApiError(400, "SIGNUP_FAILED", created.error?.message ?? "Could not create account.");
    }
    uid = created.data.user.id;
  }

  // Always force role = 'student' on self-signup.
  const { error: profErr } = await db.from("profiles").insert({
    id: uid,
    role: "student",
    full_name: fullName,
    email: normalizedEmail,
    is_active: true,
  });
  if (profErr) {
    await db.auth.admin.deleteUser(uid);
    throw new ApiError(500, "PROFILE_FAILED", "Could not finish creating your profile.");
  }

  await audit(uid, "signup", "profile", uid, { ip, requireEmailConfirm: requireConfirm });
  return NextResponse.json(
    {
      ok: true,
      id: uid,
      role: "student",
      emailVerificationRequired: requireConfirm,
      message: requireConfirm ? "Account created. Please verify your email before signing in." : "Account created.",
    },
    { status: 201 },
  );
});
