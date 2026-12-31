"use client";

export type DeviceType = "pc" | "tablet" | "phone";

/** Best-effort device class from the user agent and touch support. Used for the per-test device rule. */
export function detectDevice(): DeviceType {
  if (typeof navigator === "undefined") return "pc";
  const ua = navigator.userAgent;
  if (/iPhone|iPod|Windows Phone|Android.*Mobile|Mobile.*Firefox|BlackBerry/i.test(ua)) return "phone";
  if (/iPad|Tablet|Android/i.test(ua)) return "tablet";
  // iPadOS 13+ reports itself as a Mac; touch points give it away.
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return "tablet";
  return "pc";
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&") + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]) : null;
}

export const fullscreenSupported = () => typeof document !== "undefined" && !!document.fullscreenEnabled;
