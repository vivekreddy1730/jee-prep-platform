import type { Metadata } from "next";
import Link from "next/link";
import { AppShell, STUDENT_NAV } from "@/components/AppShell";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { Preferences } from "@/components/a11y/Preferences";
import { requirePage } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "More" };

const TINTS = ["from-indigo-500 to-violet-500", "from-pink-500 to-rose-500", "from-cyan-500 to-sky-500", "from-emerald-500 to-teal-500", "from-amber-500 to-orange-500", "from-fuchsia-500 to-purple-500"];

/** Phone/tablet: every screen in one place. */
export default async function MorePage() {
  const ctx = await requirePage("student");
  const items = [
    ...STUDENT_NAV,
    { href: "/settings/notifications", label: "Notifications", icon: "sparkles" },
    { href: "/system-check", label: "Device check", icon: "check" },
    { href: "/help", label: "How exams work", icon: "target" },
  ];
  return (
    <AppShell profile={ctx.profile}>
      <PageHeader title="All screens" subtitle="Everything for your JEE journey, one tap away." />
      <ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((n, i) => (
          <li key={n.href}>
            <Link href={n.href} className="card card-hover btn-press flex min-h-[104px] flex-col items-center justify-center gap-2 p-3 text-center font-semibold">
              <span aria-hidden="true" className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ${TINTS[i % TINTS.length]} text-white shadow-lg`}>
                <Icon name={n.icon} className="h-5 w-5" />
              </span>
              {n.label}
            </Link>
          </li>
        ))}
      </ul>
      <section className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-bold">Display</h2>
          <p className="text-sm text-muted">Theme and text size for this device.</p>
        </div>
        <div className="[&_button]:!inline-block">
          <Preferences />
        </div>
      </section>
    </AppShell>
  );
}
