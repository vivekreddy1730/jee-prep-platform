import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "How to take a test" };

export default function HelpPage() {
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">How to take a test</h1>
      <p className="text-muted">
        Practise first with the <Link href="/demo" className="text-brand underline">demo test</Link> — it works exactly like the real one and
        nothing is saved.
      </p>

      <Card title="Before the test">
        <ul className="list-disc space-y-1 pl-5">
          <li>Use Chrome, Edge, Firefox or Samsung Internet (latest version). On iPhone/iPad use Safari.</li>
          <li>Charge your device and keep it plugged in. Sign in 10 minutes early.</li>
          <li>Some tests (usually grand tests) must be taken on a computer; your dashboard shows this in advance.</li>
          <li>Sign in on one device only. Signing in elsewhere signs you out here.</li>
        </ul>
      </Card>

      <Card title="During the test">
        <ul className="list-disc space-y-1 pl-5">
          <li>The timer is controlled by the server. Changing your device clock does nothing.</li>
          <li>
            Choosing an option does not save it. Press <b>Save &amp; Next</b> or <b>Mark for Review &amp; Next</b> to save.
          </li>
          <li>
            <b>Answered &amp; Marked for Review</b> answers are evaluated. <b>Marked for Review</b> without an answer is not.
          </li>
          <li>For numerical questions, type the number with the on-screen keypad or your keyboard.</li>
          <li>The test stays in full screen. Leaving full screen or switching apps is recorded; too many times submits the test automatically.</li>
          <li>
            If the internet drops, keep answering. Your answers are kept on this device and sent when the connection returns. If your device
            stops working, sign in on another device after 2 minutes — you continue from your last saved answers.
          </li>
          <li>The test submits automatically when the time is up.</li>
        </ul>
      </Card>

      <Card title="Question palette">
        <ul className="space-y-2">
          <li className="flex items-center gap-3"><span className="pal pal-not_visited">1</span> Not visited</li>
          <li className="flex items-center gap-3"><span className="pal pal-not_answered">2</span> Not answered (round top)</li>
          <li className="flex items-center gap-3"><span className="pal pal-answered">3</span> Answered (round bottom)</li>
          <li className="flex items-center gap-3"><span className="pal pal-marked">4</span> Marked for review (circle)</li>
          <li className="flex items-center gap-3"><span className="pal pal-answered_marked">5</span> Answered &amp; marked for review (circle with tick) — evaluated</li>
        </ul>
      </Card>

      <Card title="Keyboard shortcuts (computer)">
        <ul className="list-disc space-y-1 pl-5">
          <li><kbd>1</kbd>–<kbd>4</kbd>: choose option A–D · <kbd>S</kbd>: Save &amp; Next · <kbd>M</kbd>: Mark for Review &amp; Next · <kbd>C</kbd>: Clear</li>
          <li><kbd>←</kbd> / <kbd>→</kbd>: previous / next question</li>
        </ul>
      </Card>
    </main>
  );
}
