/**
 * App frame. Student: glass top bar on PC, floating tab bar on phone/tablet (one tap to every main screen).
 * Coach: top bar with the coach tools.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { SignOutButton } from "@/components/SignOutButton";
import { NotificationBell } from "@/components/NotificationBell";
import { Heartbeat } from "@/components/Heartbeat";
import { BottomTabs, MenuLinks, TopNav, type NavItem } from "@/components/NavLinks";
import type { Profile } from "@/lib/auth/guard";

const STUDENT_NAV: NavItem[] = [
  { href: "/", label: "Today", icon: "home" },
  { href: "/tests", label: "Exams", icon: "exam" },
  { href: "/reports", label: "Reports", icon: "chart" },
  { href: "/syllabus", label: "Syllabus", icon: "book" },
  { href: "/timetable", label: "Timetable", icon: "calendar" },
  { href: "/quiz", label: "Quiz", icon: "zap" },
  { href: "/errors", label: "Error Notebook", short: "Errors", icon: "notebook" },
  { href: "/library", label: "Library", icon: "folder" },
  { href: "/resources", label: "Resources", icon: "play" },
  { href: "/progress", label: "Progress", icon: "trend" },
];
const MOBILE_TABS: NavItem[] = [
  STUDENT_NAV[0],
  STUDENT_NAV[1],
  STUDENT_NAV[3],
  STUDENT_NAV[5],
  { href: "/more", label: "More", icon: "menu" },
];

const COACH_NAV: NavItem[] = [
  { href: "/coach", label: "Home", icon: "home" },
  { href: "/coach/tests", label: "Exams & papers", icon: "exam" },
  { href: "/coach/questions", label: "Question bank", icon: "bank" },
  { href: "/coach/library", label: "Library", icon: "folder" },
  { href: "/coach/resources", label: "Resources", icon: "play" },
  { href: "/coach/progress", label: "Her progress", icon: "trend" },
  { href: "/coach/syllabus", label: "Syllabus", icon: "book" },
  { href: "/coach/timetable", label: "Timetable", icon: "calendar" },
  { href: "/coach/webcam", label: "Camera flags", icon: "camera" },
  { href: "/coach/settings", label: "Settings", icon: "settings" },
];

export function AppShell({ profile, children }: { profile: Profile; children: ReactNode }) {
  const student = profile.role === "student";
  const nav = student ? STUDENT_NAV : COACH_NAV;
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2">
          <Link href={student ? "/" : "/coach"} className="mr-2 flex items-center gap-2.5">
            <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
              </svg>
            </span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-base font-bold tracking-tight text-fg">JEE Prep</span>
              <span className="block text-[11px] font-medium text-muted">{student ? "Class 11 & 12" : "Coach desk"}</span>
            </span>
          </Link>
          <TopNav items={nav} />
          <span className="flex-1 lg:hidden" />
          {!student && (
            <details className="relative lg:hidden">
              <summary className="flex min-h-tap cursor-pointer list-none items-center rounded-lg border border-line bg-surface px-3 text-sm font-medium">Menu</summary>
              <div className="absolute right-0 z-40 mt-1 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
                <MenuLinks items={nav} />
              </div>
            </details>
          )}
          {student && <NotificationBell />}
          <Link href={student ? "/more" : "/coach/settings"} aria-label="Display and settings" title="Display and settings" className="btn-press flex min-h-tap min-w-tap items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors hover:bg-surface2 hover:text-fg">
            <Icon name="settings" className="h-5 w-5" />
          </Link>
          <SignOutButton />
        </div>
      </header>
      <main id="main" className={`page-in mx-auto max-w-6xl px-4 py-5 ${student ? "pb-32 lg:pb-10" : "pb-10"}`}>
        {children}
      </main>
      {student && (
        <>
          <Heartbeat />
          <BottomTabs items={MOBILE_TABS} />
        </>
      )}
    </>
  );
}

export { STUDENT_NAV };
