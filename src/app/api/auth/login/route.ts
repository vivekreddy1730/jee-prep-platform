/** Sign in with the student or coach login from the server's environment variables. */
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, clientIp, readJson, route } from "@/lib/api";
import { supabaseServer } from "@/lib/supabase/server";
import { rateLimit, audit } from "@/lib/audit";
import { backingAccount, checkCredentials, SESSION_MAX_AGE } from "@/lib/auth/credentials";
import { SESSION_COOKIE } from "@/lib/auth/guard";
import { touchActivity } from "@/lib/activity";
import { getRequestId, logger } from "@/lib/logger";
import { isDemoMode } from "@/lib/demo-mode";
import { createDemoGuestSession, guestLimits } from "@/lib/demo-guest";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({ login: z.string().trim().min(1).max(120), password: z.string().min(1).max(200) });

export const POST = route(async (req: Request) => {
  const requestId = getRequestId(req);
  const { login, password } = await readJson(req, Body);
  const ip = clientIp(req);
  const demo = isDemoMode();
  const maxAttempts = demo ? 10 : 20;
  if (!(await rateLimit(`login:ip:${ip}`, maxAttempts, 600, { failClosed: true }))) {
    logger.warn("login rate limited", { requestId, route: "/api/auth/login", ip });
    throw new ApiError(429, "RATE_LIMITED", "Too many attempts. Please wait 10 minutes and try again.");
  }

  const account = checkCredentials(login, password);
  if (!account) {
    logger.warn("login rejected", { requestId, route: "/api/auth/login", ip });
    throw new ApiError(401, "INVALID_LOGIN", "User ID or password is wrong.");
  }

  const supabase = await supabaseServer();
  let creds = backingAccount(account);
  let guestCreatedId: string | null = null;

  if (demo && account === "student") {
    const { maxPerHour } = guestLimits();
    if (!(await rateLimit("demo:guest:hour", maxPerHour, 3600, { failClosed: true }))) {
      logger.warn("demo hourly guest cap reached", { requestId, route: "/api/auth/login", ip });
      throw new ApiError(429, "DEMO_BUSY", "The public demo has reached its hourly limit. Please try again later.");
    }
    const guest = await createDemoGuestSession(supabaseAdmin());
    creds = { email: guest.email, password: guest.password };
    guestCreatedId = guest.userId;
  }

  const { error, data } = await supabase.auth.signInWithPassword(creds);
  if (error || !data.user) {
    if (guestCreatedId) await supabaseAdmin().auth.admin.deleteUser(guestCreatedId).catch(() => undefined);
    console.error("backing sign-in failed", error);
    throw new ApiError(500, "LOGIN_SETUP", "The app is not set up yet. The coach needs to run npm run setup.");
  }
  const jar = await cookies();
  // In DEMO_MODE, always issue a fresh device marker for the new isolated guest session.
  if (demo || !jar.get(SESSION_COOKIE)) {
    jar.set(SESSION_COOKIE, randomUUID(), { httpOnly: false, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_MAX_AGE });
  }
  if (account === "student") await touchActivity({ login: true }, data.user.id);
  await audit(data.user.id, "login", "profile", data.user.id, { ip, account, demoGuest: Boolean(guestCreatedId) });
  return NextResponse.json({ home: account === "coach" ? "/coach" : "/", role: account });
});
