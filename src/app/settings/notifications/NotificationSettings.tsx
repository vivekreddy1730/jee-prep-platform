"use client";
import { useEffect, useState } from "react";
import { Alert, Button, Card } from "@/components/ui";
import { api } from "@/lib/client-api";

type Prefs = { email: boolean; push: boolean; study_reminders: boolean };

function urlB64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function NotificationSettings({ initial, vapidKey, hasEmail, isStudent }: { initial: Prefs; vapidKey: string | null; hasEmail: boolean; isStudent: boolean }) {
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [device, setDevice] = useState<"unsupported" | "off" | "on" | "blocked" | "checking">("checking");
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !vapidKey) return setDevice("unsupported");
      if (Notification.permission === "denied") return setDevice("blocked");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setDevice(sub ? "on" : "off");
    })().catch(() => setDevice("unsupported"));
  }, [vapidKey]);

  async function save(next: Prefs) {
    setPrefs(next);
    try {
      await api("/api/me/preferences", { method: "PUT", json: next });
      setMsg({ kind: "ok", text: "Saved." });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
  }

  async function enableDevice() {
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setDevice(perm === "denied" ? "blocked" : "off");
        return;
      }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(vapidKey!) });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await api("/api/push/subscribe", { method: "POST", json: { endpoint: json.endpoint, keys: json.keys } });
      setDevice("on");
      await api("/api/push/test", { method: "POST", json: {} });
      setMsg({ kind: "ok", text: "This device will now get notifications. A test notification was sent." });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message || "Could not turn on notifications." });
    }
  }

  async function disableDevice() {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api("/api/push/unsubscribe", { method: "POST", json: { endpoint: sub.endpoint } }).catch(() => {});
      await sub.unsubscribe();
    }
    setDevice("off");
  }

  return (
    <div className="space-y-4">
      <Card title="This device">
        {device === "checking" && <p className="text-muted">Checking…</p>}
        {device === "unsupported" && (
          <p className="text-muted">
            {vapidKey ? "This browser cannot show notifications. On iPhone, add the site to your Home Screen first (Share → Add to Home Screen), then open it from there." : "Push notifications are not set up on this server yet. You still get notifications in the bell at the top."}
          </p>
        )}
        {device === "blocked" && <Alert kind="warn">Notifications are blocked for this site. Allow them in your browser&apos;s site settings, then reload.</Alert>}
        {device === "off" && (
          <>
            <p className="mb-2">Get test reminders, results, revision reminders and doubt replies on this device.</p>
            <Button onClick={enableDevice}>Turn on notifications</Button>
          </>
        )}
        {device === "on" && (
          <div className="flex flex-wrap items-center gap-2">
            <span>Notifications are on for this device.</span>
            <Button variant="secondary" onClick={() => api("/api/push/test", { method: "POST", json: {} }).then(() => setMsg({ kind: "info", text: "Test notification sent." }))}>
              Send a test
            </Button>
            <Button variant="ghost" onClick={disableDevice}>
              Turn off
            </Button>
          </div>
        )}
      </Card>
      <Card title="What to send">
        <div className="space-y-2">
          <Toggle label="Push notifications on my devices" checked={prefs.push} onChange={(v) => save({ ...prefs, push: v })} />
          <Toggle label={hasEmail ? "Email (results, test reminders, weekly summary)" : "Email (no email address on your account)"} checked={prefs.email && hasEmail} disabled={!hasEmail} onChange={(v) => save({ ...prefs, email: v })} />
          {isStudent && <Toggle label="Morning study plan and revision reminders" checked={prefs.study_reminders} onChange={(v) => save({ ...prefs, study_reminders: v })} />}
        </div>
      </Card>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
    </div>
  );
}

function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex min-h-tap items-center gap-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" className="h-5 w-5" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
