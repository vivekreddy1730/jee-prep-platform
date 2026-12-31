"use client";
/**
 * Level 1 browser lockdown. Deters and records; it cannot stop other apps or devices
 * (this is stated on the instructions page).
 *
 * Counted as violations (sent to the server): leaving fullscreen, switching tab/app, focusing another window,
 * shrinking the window to sit beside another one, or connecting a second screen.
 * onAway(true) fires whenever the exam is not the focused, full-size window: the screen hides the paper until
 * she comes back, so another site can never be used side by side with the questions.
 * Blocked silently (not counted, to avoid punishing accidental key presses): right-click, copy, cut, paste,
 * text selection, print and developer shortcuts.
 */
import { useEffect, useRef } from "react";
import type { ViolationKind } from "./store";

interface Options {
  enabled: boolean;
  onViolation: (kind: ViolationKind) => void;
  onFullscreenLost: () => void;
  onAway?: (away: boolean) => void;
}

/** True when the window is much smaller than the screen (snapped beside another window / split screen). */
export function windowTooSmall(): boolean {
  if (typeof window === "undefined" || window.matchMedia("(pointer: coarse)").matches) return false; // phones/tablets rotate and resize
  return window.innerWidth < window.screen.availWidth * 0.85 || window.innerHeight < window.screen.availHeight * 0.7;
}

/** Chrome/Edge: true when more than one monitor is connected. */
export function secondScreen(): boolean {
  return typeof window !== "undefined" && (window.screen as Screen & { isExtended?: boolean }).isExtended === true;
}

export function useLockdown({ enabled, onViolation, onFullscreenLost, onAway }: Options) {
  const lastSwitch = useRef(0);
  const cb = useRef({ onViolation, onFullscreenLost, onAway });
  cb.current = { onViolation, onFullscreenLost, onAway };

  useEffect(() => {
    if (!enabled) return;
    const isInput = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        cb.current.onViolation("fullscreen_exit");
        cb.current.onFullscreenLost();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        lastSwitch.current = Date.now();
        cb.current.onAway?.(true);
        cb.current.onViolation("tab_switch");
      }
    };
    const onFocus = () => {
      if (document.visibilityState === "visible" && !windowTooSmall() && !secondScreen()) cb.current.onAway?.(false);
    };
    let smallCounted = false;
    const onResize = () => {
      if (windowTooSmall()) {
        cb.current.onAway?.(true);
        if (!smallCounted) {
          smallCounted = true;
          cb.current.onViolation("blur");
        }
      } else {
        smallCounted = false;
        if (document.hasFocus()) cb.current.onAway?.(false);
      }
    };
    const onScreenChange = () => {
      if (secondScreen()) {
        cb.current.onAway?.(true);
        cb.current.onViolation("blur");
      }
    };
    let blurTimer: ReturnType<typeof setTimeout> | undefined;
    const onBlur = () => {
      // A tab switch also fires blur; only count blur when the page stays visible (another window took focus).
      cb.current.onAway?.(true);
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (document.visibilityState === "visible" && !document.hasFocus() && Date.now() - lastSwitch.current > 1500) {
          cb.current.onViolation("blur");
        }
      }, 600);
    };
    const block = (e: Event) => {
      if (!isInput(e.target)) e.preventDefault();
    };
    const blockAlways = (e: Event) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (
        (mod && ["c", "x", "v", "a", "p", "s", "u", "f", "g", "r"].includes(k)) ||
        (mod && e.shiftKey && ["i", "j", "c", "k"].includes(k)) ||
        k === "f12" ||
        k === "printscreen" ||
        (e.altKey && k === "tab")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ""; // browser shows "Leave site?" — answers are saved anyway
    };

    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("resize", onResize);
    (window.screen as Screen & { addEventListener?: Window["addEventListener"] }).addEventListener?.("change", onScreenChange);
    document.addEventListener("contextmenu", blockAlways);
    document.addEventListener("copy", blockAlways);
    document.addEventListener("cut", blockAlways);
    document.addEventListener("paste", block);
    document.addEventListener("selectstart", block);
    document.addEventListener("dragstart", blockAlways);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      clearTimeout(blurTimer);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("resize", onResize);
      (window.screen as Screen & { removeEventListener?: Window["removeEventListener"] }).removeEventListener?.("change", onScreenChange);
      document.removeEventListener("contextmenu", blockAlways);
      document.removeEventListener("copy", blockAlways);
      document.removeEventListener("cut", blockAlways);
      document.removeEventListener("paste", block);
      document.removeEventListener("selectstart", block);
      document.removeEventListener("dragstart", blockAlways);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [enabled]);
}

export async function enterFullscreen(): Promise<boolean> {
  try {
    if (!document.fullscreenElement && document.fullscreenEnabled) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    return !!document.fullscreenElement;
  } catch {
    return false;
  }
}
