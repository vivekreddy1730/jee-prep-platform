import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/auth/guard";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { TimetableAdmin, type TemplateRow } from "./TimetableAdmin";

export const metadata: Metadata = { title: "Timetables" };
export const dynamic = "force-dynamic";

export default async function AdminTimetablePage() {
  const ctx = await requirePage("admin");
  const db = supabaseAdmin();
  const [{ data: templates }, { data: batches }] = await Promise.all([
    db.from("timetable_templates").select("id, name, valid_from, valid_to, is_active, created_at, batches(name), timetable_slots(count)").order("created_at", { ascending: false }),
    db.from("batches").select("id, name").order("name"),
  ]);
  const rows: TemplateRow[] = ((templates ?? []) as unknown as { id: string; name: string; valid_from: string; valid_to: string; is_active: boolean; batches: { name: string } | null; timetable_slots: { count: number }[] }[]).map((t) => ({
    id: t.id,
    name: t.name,
    validFrom: t.valid_from,
    validTo: t.valid_to,
    isActive: t.is_active,
    batch: t.batches?.name ?? "",
    slots: t.timetable_slots?.[0]?.count ?? 0,
  }));
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="Timetables and exam schedule" subtitle="Upload a batch timetable (dated or weekly) and the test calendar." />
      <TimetableAdmin templates={rows} batches={batches ?? []} />
    </AppShell>
  );
}
