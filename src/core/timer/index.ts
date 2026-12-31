/**
 * Timer maths. The server's clock is the only source of truth: the client only measures the
 * difference between its own clock and the server's (the offset) and displays the remaining time.
 */

/** Offset to add to Date.now() to get server time. Uses the midpoint of the request round trip. */
export function clockOffset(serverNowIso: string, requestSentMs: number, responseReceivedMs: number): number {
  const serverMs = Date.parse(serverNowIso);
  const midpoint = requestSentMs + (responseReceivedMs - requestSentMs) / 2;
  return serverMs - midpoint;
}

/** Milliseconds left, never below zero. */
export function remainingMs(endsAtIso: string, offsetMs: number, nowMs: number): number {
  return Math.max(0, Date.parse(endsAtIso) - (nowMs + offsetMs));
}

/** "2:05:09" or "05:09". */
export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Default warning points, in minutes before the end. */
export const WARNING_MINUTES = [30, 10, 5] as const;

/**
 * Which warnings were crossed between two readings. Returns e.g. [10] when the time left
 * goes from 10:01 to 09:59. Robust to the tab sleeping: a jump across several points returns all.
 */
export function crossedWarnings(prevMs: number, nowMs: number, minutes: readonly number[] = WARNING_MINUTES): number[] {
  return minutes.filter((m) => {
    const point = m * 60_000;
    return prevMs > point && nowMs <= point;
  });
}
