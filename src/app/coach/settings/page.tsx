import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage, COACH } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SettingsForm } from "./SettingsForm";
import { StudentSettings } from "./StudentSettings";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ctx = await requirePage(...COACH);
  const { data: settings } = await supabaseAdmin().from("app_settings").select("key, value");
  const s = Object.fromEntries((settings ?? []).map((r) => [r.key, r.value]));
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Settings" subtitle="Logins are set in the server's environment variables (see README → Logins)." />
      <div className="space-y-4">
        <StudentSettings initial={(s.student ?? {}) as Record<string, unknown>} />
        <SettingsForm initial={s} />
      </div>
    </AppShell>
  );
}
