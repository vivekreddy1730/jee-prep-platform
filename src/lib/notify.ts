import "server-only";
import { isDemoMode } from "@/lib/demo-mode";
/**
 * In-app notifications (always) + optional email (Brevo) and Web Push (VAPID) when configured.
 * Never throws: a failed notification must not break the action that triggered it.
 */
import { supabaseAdmin } from "@/lib/supabase/admin";

export interface NotificationInput {
  kind: string;
  title: string;
  body?: string;
  link?: string;
  /** Same key for the same user is stored once (cron jobs can run repeatedly). */
  dedupeKey?: string;
  /** Also send by email / push where the user has them. */
  channels?: { email?: boolean; push?: boolean };
}

export async function notify(userIds: string[], n: NotificationInput): Promise<number> {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return 0;
  const db = supabaseAdmin();
  const rows = ids.map((user_id) => ({
    user_id,
    kind: n.kind,
    title: n.title,
    body: n.body ?? "",
    link: n.link ?? null,
    dedupe_key: n.dedupeKey ?? null,
  }));
  const { data, error } = n.dedupeKey
    ? await db.from("notifications").upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }).select("user_id")
    : await db.from("notifications").insert(rows).select("user_id");
  if (error) {
    console.error("notify failed", error);
    return 0;
  }
  const fresh = ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  if (fresh.length && n.channels?.push) await sendPush(fresh, n).catch((e) => console.error("push failed", e));
  if (fresh.length && n.channels?.email) await sendEmails(fresh, n).catch((e) => console.error("email failed", e));
  return fresh.length;
}

/** Staff of every batch the student belongs to. */
export async function facultyOfStudent(studentId: string): Promise<string[]> {
  const db = supabaseAdmin();
  const { data: mine } = await db.from("batch_members").select("batch_id").eq("user_id", studentId);
  const batchIds = (mine ?? []).map((m) => m.batch_id);
  if (!batchIds.length) {
    const { data: admins } = await db.from("profiles").select("id").eq("role", "admin").eq("is_active", true);
    return (admins ?? []).map((a) => a.id);
  }
  const { data } = await db.from("batch_members").select("user_id").in("batch_id", batchIds).eq("member_role", "faculty");
  return (data ?? []).map((d) => d.user_id);
}

// ---------------------------------------------------------------------------- push

async function sendPush(userIds: string[], n: NotificationInput) {
  if (isDemoMode()) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return;
  const webpush = (await import("web-push")).default;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.org", pub, priv);
  const db = supabaseAdmin();
  const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, keys").in("user_id", userIds);
  const payload = JSON.stringify({ title: n.title, body: n.body ?? "", link: n.link ?? "/" });
  await Promise.all(
    ((subs ?? []) as { id: string; endpoint: string; keys: { p256dh: string; auth: string } }[]).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 3600 });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", s.id); // expired device
      }
    }),
  );
}

// ---------------------------------------------------------------------------- email

async function sendEmails(userIds: string[], n: NotificationInput) {
  const key = process.env.BREVO_API_KEY;
  if (!key) return;
  const { data } = await supabaseAdmin().from("profiles").select("email, full_name").in("id", userIds).not("email", "is", null);
  const to = ((data ?? []) as { email: string; full_name: string }[]).filter((p) => !p.email.endsWith("@students.invalid"));
  if (!to.length) return;
  await sendEmail(
    to.map((p) => ({ email: p.email, name: p.full_name })),
    n.title,
    `<p>${escapeHtml(n.body ?? "")}</p>${n.link ? `<p><a href="${appUrl(n.link)}">Open in JEE Prep</a></p>` : ""}`,
  );
}

export async function sendEmail(to: { email: string; name?: string }[], subject: string, html: string): Promise<boolean> {
  if (isDemoMode()) return false;
  const key = process.env.BREVO_API_KEY;
  if (!key || !to.length) return false;
  const from = parseFrom(process.env.EMAIL_FROM || "JEE Prep <noreply@example.org>");
  // Brevo allows up to 99 recipients per message via messageVersions; send one message per recipient for privacy.
  for (const r of to) {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: from, to: [r], subject, htmlContent: html }),
    });
    if (!res.ok) console.error("brevo", res.status, await res.text().catch(() => ""));
  }
  return true;
}

function parseFrom(s: string) {
  const m = s.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim(), email: m[2].trim() } : { email: s.trim() };
}

export function appUrl(path: string) {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "") + path;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
