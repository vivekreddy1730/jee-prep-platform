"use client";
/** Study timer (start / stop). Survives refresh: the running session lives in the database. */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

export function StudyTimer() {
  const router = useRouter();
  const [started, setStarted] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/study", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => setStarted(b.running?.started_at ?? null))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [started]);

  async function act(action: "start" | "stop") {
    setBusy(true);
    const r = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).then((x) => x.json()).catch(() => null);
    setBusy(false);
    if (action === "start") setStarted(r?.running?.started_at ?? null);
    else {
      setStarted(null);
      router.refresh();
    }
  }

  const secs = started ? Math.max(0, Math.floor((now - Date.parse(started)) / 1000)) : 0;
  const hh = String(Math.floor(secs / 3600)).padStart(2, "0");
  const mm = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
  const ss = String(secs % 60).padStart(2, "0");
  return (
    <div className="mt-3 flex items-center gap-3 rounded-xl bg-bg p-3">
      <span className="font-mono text-2xl font-bold tabular-nums" role="timer" aria-label="Study timer">
        {hh}:{mm}:{ss}
      </span>
      {started ? (
        <Button variant="danger" onClick={() => act("stop")} disabled={busy}>
          ■ Stop
        </Button>
      ) : (
        <Button variant="ok" onClick={() => act("start")} disabled={busy}>
          ▶ Start study timer
        </Button>
      )}
    </div>
  );
}
