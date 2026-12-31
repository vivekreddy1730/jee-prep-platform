import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { NotificationSettings } from "./NotificationSettings";

export const metadata: Metadata = { title: "Notification settings" };
export const dynamic = "force-dynamic";

export default async function NotificationSettingsPage() {
  const ctx = await requirePage();
  const { data } = await supabaseAdmin().from("profiles").select("notification_prefs").eq("id", ctx.userId).single();
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Notification settings" />
      <NotificationSettings
        initial={data?.notification_prefs ?? { email: true, push: true, study_reminders: true }}
        vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
        hasEmail={!!ctx.profile.email && !ctx.profile.email.endsWith("@students.invalid")}
        isStudent={ctx.profile.role === "student"}
      />
    </AppShell>
  );
}
