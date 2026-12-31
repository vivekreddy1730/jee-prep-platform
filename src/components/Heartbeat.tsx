"use client";
/** Counts active time in the app: every 60 s while the page is visible (and once when it is hidden). */
import { useEffect } from "react";

export function Heartbeat() {
  useEffect(() => {
    let last = Date.now();
    const send = () => {
      const seconds = Math.min(120, Math.round((Date.now() - last) / 1000));
      last = Date.now();
      if (seconds < 5) return;
      const body = JSON.stringify({ seconds });
      if (document.visibilityState === "hidden" && navigator.sendBeacon) navigator.sendBeacon("/api/activity", new Blob([body], { type: "application/json" }));
      else fetch("/api/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => undefined);
    };
    const id = setInterval(() => document.visibilityState === "visible" && send(), 60_000);
    const onVis = () => (document.visibilityState === "hidden" ? send() : (last = Date.now()));
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return null;
}
