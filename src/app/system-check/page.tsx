import type { Metadata } from "next";
import Link from "next/link";
import { SystemCheck } from "./SystemCheck";

export const metadata: Metadata = { title: "System check" };

/** Public page: students check their device before a test (no sign-in needed). */
export default function SystemCheckPage() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-bold">Check your device</h1>
      <p className="mt-1 text-muted">Run this a day before the test on the device you will use. It takes about 10 seconds.</p>
      <SystemCheck />
      <p className="mt-6 text-sm">
        <Link href="/demo" className="underline">
          Try the demo test
        </Link>{" "}
        ·{" "}
        <Link href="/help" className="underline">
          How to take a test
        </Link>{" "}
        ·{" "}
        <Link href="/login" className="underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
