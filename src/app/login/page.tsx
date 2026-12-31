import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./LoginForm";
import { Preferences } from "@/components/a11y/Preferences";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Sign in" };

const FEATURES = [
  { icon: "exam", text: "NTA-style mock exams with server timer" },
  { icon: "chart", text: "Instant performance & mistake reports" },
  { icon: "book", text: "Syllabus tracking & daily revision quizzes" },
  { icon: "calendar", text: "Structured study timetable & streaks" },
];

export default function LoginPage() {
  return (
    <main id="main" className="relative flex min-h-screen flex-col bg-bg">
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
          </span>
          <span className="text-base font-bold tracking-tight text-fg">JEE Prep</span>
        </div>
        <Preferences />
      </header>
      <div className="page-in mx-auto grid w-full max-w-4xl flex-1 items-center gap-10 px-4 py-10 md:grid-cols-2">
        <div className="text-center md:text-left">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand">Class 11 &amp; 12 Preparation</p>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight text-fg sm:text-4xl">
            Focused preparation for JEE Main &amp; Advanced
          </h1>
          <p className="mt-3 text-base text-muted">
            Calm, distraction-free mock tests, instant analysis reports, and daily study tracking in one place.
          </p>
          <ul className="mt-7 hidden gap-3 md:grid">
            {FEATURES.map((f) => (
              <li key={f.text} className="flex items-center gap-3 text-sm font-medium text-fg">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-brand">
                  <Icon name={f.icon} className="h-4 w-4" />
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="card mx-auto w-full max-w-sm p-6 sm:p-7">
          <h2 className="text-xl font-bold text-fg">Sign in</h2>
          <p className="mb-5 mt-1 text-sm text-muted">Enter your credentials to continue.</p>
          <LoginForm />
          <p className="mt-5 border-t border-line pt-4 text-center text-sm text-muted">
            <Link href="/demo" className="font-semibold text-brand hover:underline">
              Try exam screen
            </Link>{" "}
            ·{" "}
            <Link href="/system-check" className="font-semibold text-brand hover:underline">
              Device check
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
