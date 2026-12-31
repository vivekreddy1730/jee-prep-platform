"use client";
/** System check + "I have read the instructions" + Start. Starting calls the start_attempt RPC (server checks time and device). */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card } from "@/components/ui";
import { examRpc } from "@/lib/exam/rpc-client";
import { detectDevice, fullscreenSupported, readCookie, type DeviceType } from "@/lib/exam/device";
import { codeFromRpcError, messageFor } from "@/lib/messages";
import { Countdown } from "@/components/Countdown";

interface Check {
  label: string;
  ok: boolean | null;
  detail: string;
}

function browserCheck(): Check {
  const ua = navigator.userAgent;
  const m = ua.match(/(?:Chrome|CriOS)\/(\d+)/) || ua.match(/Edg\/(\d+)/) || ua.match(/Firefox\/(\d+)/) || ua.match(/Version\/(\d+).*Safari/);
  const version = m ? Number(m[1]) : 0;
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|Edg|Firefox/.test(ua);
  const ok = isSafari ? version >= 16 : version >= 110;
  return { label: "Browser", ok, detail: ok ? "Supported" : "Please update your browser (Chrome, Edge, Firefox or Safari 16+)" };
}

export function StartPanel({
  testId,
  startsAt,
  allowedDevices,
  existingAttempt,
}: {
  testId: string;
  startsAt: string;
  allowedDevices: string;
  existingAttempt: { id: string; status: string } | null;
}) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [device, setDevice] = useState<DeviceType>("pc");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const d = detectDevice();
    setDevice(d);
    const deviceOk = allowedDevices === "any" || (allowedDevices === "pc_tablet" && d !== "phone") || (allowedDevices === "pc_only" && d === "pc");
    const base: Check[] = [
      browserCheck(),
      { label: "Device", ok: deviceOk, detail: deviceOk ? `This ${d === "pc" ? "computer" : d} is allowed` : "This test cannot be taken on this device" },
      { label: "Full screen", ok: fullscreenSupported() ? true : null, detail: fullscreenSupported() ? "Supported" : "Not available on this device (the test still works)" },
      { label: "Internet", ok: null, detail: "Checking…" },
    ];
    setChecks(base);
    const t0 = performance.now();
    fetch("/api/health", { cache: "no-store" })
      .then((r) => {
        const ms = Math.round(performance.now() - t0);
        setChecks((c) => c.map((x) => (x.label === "Internet" ? { ...x, ok: r.ok, detail: r.ok ? `Connected (${ms} ms)` : "Server not reachable" } : x)));
      })
      .catch(() => setChecks((c) => c.map((x) => (x.label === "Internet" ? { ...x, ok: false, detail: "No connection" } : x))));

    const tick = () => setOpen(Date.parse(startsAt) <= Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [allowedDevices, startsAt]);

  async function start() {
    setBusy(true);
    setError(null);
    // Make this device the one that writes the exam (switching phone ↔ PC is fine between exams).
    const claim = await fetch("/api/session/claim", { method: "POST", cache: "no-store" }).then((r) => r.json().then((b) => ({ ok: r.ok, b }))).catch(() => ({ ok: false, b: null }));
    if (!claim.ok) {
      setError(messageFor(claim.b?.error?.code ?? "NETWORK", claim.b?.error?.message));
      setBusy(false);
      return;
    }
    const sid: string = claim.b.sessionId;
    const { data, error } = await examRpc<{ attempt_id: string }>("start_attempt", {
      p_test_id: testId,
      p_session_id: sid,
      p_device: { type: device, ua: navigator.userAgent },
    });
    if (error) {
      setError(messageFor(codeFromRpcError(error), error.message));
      setBusy(false);
      return;
    }
    router.push(`/exam/${data!.attempt_id}`);
  }

  if (existingAttempt && existingAttempt.status !== "in_progress") {
    return (
      <Card title="Already submitted">
        <Button onClick={() => router.push(`/results/${existingAttempt.id}`)}>View result</Button>
      </Card>
    );
  }

  const blocking = checks.some((c) => c.ok === false && c.label !== "Internet");
  return (
    <Card title="Ready to start?" className="h-fit lg:sticky lg:top-4">
      <ul className="space-y-2" aria-label="System check">
        {checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2">
            <span aria-hidden="true" className={c.ok === false ? "text-bad" : c.ok ? "text-ok" : "text-muted"}>
              {c.ok === false ? "✕" : c.ok ? "✓" : "•"}
            </span>
            <span>
              <b>{c.label}:</b> {c.detail}
            </span>
          </li>
        ))}
      </ul>
      <label className="mt-4 flex min-h-tap cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I have read and understood the instructions.</span>
      </label>
      {error && <div className="mt-3"><Alert kind="error">{error}</Alert></div>}
      <Button className="mt-4 w-full text-lg" disabled={!agreed || busy || blocking || !open} onClick={start}>
        {busy ? "Starting…" : existingAttempt ? "Continue the test" : open ? "Start the test" : "Not open yet"}
      </Button>
      {!open && <p className="mt-2 text-center"><Countdown to={startsAt} /></p>}
    </Card>
  );
}
