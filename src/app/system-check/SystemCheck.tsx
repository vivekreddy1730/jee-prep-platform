"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

type State = "wait" | "ok" | "warn" | "bad";
interface Row {
  key: string;
  label: string;
  state: State;
  detail: string;
}

const ICON: Record<State, string> = { wait: "…", ok: "✓", warn: "!", bad: "✗" };
const TONE: Record<State, string> = { wait: "border-line", ok: "border-ok bg-ok/10", warn: "border-amber-500 bg-amber-500/10", bad: "border-bad bg-bad/10" };

function browserInfo(): { name: string; version: number } {
  const ua = navigator.userAgent;
  const m =
    ua.match(/(SamsungBrowser)\/(\d+)/) || ua.match(/(Edg)\/(\d+)/) || ua.match(/(Firefox)\/(\d+)/) || ua.match(/(Chrome)\/(\d+)/) || ua.match(/Version\/(\d+).*(Safari)/);
  if (!m) return { name: "Unknown", version: 0 };
  if (m[2] === "Safari") return { name: "Safari", version: Number(m[1]) };
  const names: Record<string, string> = { SamsungBrowser: "Samsung Internet", Edg: "Edge", Firefox: "Firefox", Chrome: "Chrome" };
  return { name: names[m[1]] ?? m[1], version: Number(m[2]) };
}

export function SystemCheck() {
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    const out: Row[] = [];
    const push = (r: Row) => {
      out.push(r);
      setRows([...out]);
    };

    const b = browserInfo();
    const min: Record<string, number> = { Chrome: 100, Edge: 100, Firefox: 100, Safari: 16, "Samsung Internet": 20 };
    push({
      key: "browser",
      label: "Browser",
      state: b.version >= (min[b.name] ?? 999) ? "ok" : b.name === "Unknown" ? "warn" : "bad",
      detail: `${b.name} ${b.version || ""}. ${b.version >= (min[b.name] ?? 999) ? "Supported." : "Please update, or use the latest Chrome, Edge or Firefox."}`,
    });

    const w = window.innerWidth;
    const device = w < 640 ? "phone" : w < 1024 ? "tablet" : "computer";
    push({ key: "device", label: "Screen", state: "ok", detail: `${w}×${window.innerHeight} (${device}). Some tests allow only a computer or tablet; check the test's instructions.` });

    let storageOk = false;
    try {
      localStorage.setItem("__check", "1");
      localStorage.removeItem("__check");
      storageOk = true;
    } catch {}
    push({ key: "storage", label: "Saving answers on this device", state: storageOk ? "ok" : "bad", detail: storageOk ? "Works. Answers stay safe if the internet drops." : "Blocked (private mode?). Open a normal window." });

    const fs = !!document.documentElement.requestFullscreen;
    push({ key: "fs", label: "Full screen", state: fs ? "ok" : "warn", detail: fs ? "Supported." : "Not supported on this browser (common on iPhone). The test still works; app switching is still recorded." });

    try {
      const t0 = Date.now();
      const r = await fetch("/api/system-check", { cache: "no-store" });
      const t1 = Date.now();
      const { serverNow } = await r.json();
      const offset = Math.abs(Date.parse(serverNow) - (t0 + t1) / 2);
      push({ key: "clock", label: "Connection to the test server", state: "ok", detail: `Reached in ${t1 - t0} ms. ${offset > 120_000 ? "Your device clock is off by a few minutes; that is fine, the test uses the server's clock." : "Clock is fine."}` });
    } catch {
      push({ key: "clock", label: "Connection to the test server", state: "bad", detail: "Could not reach the server. Check your internet." });
    }

    try {
      const t0 = performance.now();
      const r = await fetch("/api/system-check?size=500", { cache: "no-store" });
      const bytes = (await r.arrayBuffer()).byteLength;
      const secs = (performance.now() - t0) / 1000;
      const mbps = (bytes * 8) / secs / 1_000_000;
      push({
        key: "speed",
        label: "Internet speed",
        state: mbps >= 1 ? "ok" : mbps >= 0.25 ? "warn" : "bad",
        detail: `About ${mbps.toFixed(1)} Mbps. ${mbps >= 1 ? "Good." : mbps >= 0.25 ? "Slow but OK: the paper downloads once, then you can answer offline." : "Very slow. Try another network before the test."}`,
      });
    } catch {
      push({ key: "speed", label: "Internet speed", state: "bad", detail: "Download test failed." });
    }

    const online = navigator.onLine;
    const battery = (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery;
    if (battery) {
      const bt = await battery.call(navigator).catch(() => null);
      if (bt) push({ key: "battery", label: "Battery", state: bt.charging || bt.level > 0.5 ? "ok" : "warn", detail: `${Math.round(bt.level * 100)}%${bt.charging ? ", charging" : ""}. ${bt.charging || bt.level > 0.5 ? "" : "Charge your device before a 3-hour test."}` });
    }
    if (!online) push({ key: "offline", label: "Network", state: "bad", detail: "You are offline." });
    setRunning(false);
  }

  useEffect(() => {
    void run();
  }, []);

  const worst = rows.some((r) => r.state === "bad") ? "bad" : rows.some((r) => r.state === "warn") ? "warn" : "ok";
  return (
    <div className="mt-4 space-y-2">
      <ul className="space-y-2" aria-live="polite">
        {rows.map((r) => (
          <li key={r.key} className={`flex gap-3 rounded-lg border-2 p-3 ${TONE[r.state]}`}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current font-bold" aria-hidden="true">
              {ICON[r.state]}
            </span>
            <div>
              <div className="font-semibold">
                {r.label} <span className="sr-only">{r.state}</span>
              </div>
              <div className="text-sm">{r.detail}</div>
            </div>
          </li>
        ))}
      </ul>
      {!running && rows.length > 0 && (
        <p role="status" className="font-semibold">
          {worst === "ok" ? "All good. You are ready for the test." : worst === "warn" ? "You can take the test. Read the notes above." : "Fix the red items before the test."}
        </p>
      )}
      <Button variant="secondary" onClick={run} disabled={running}>
        {running ? "Checking…" : "Run again"}
      </Button>
    </div>
  );
}
