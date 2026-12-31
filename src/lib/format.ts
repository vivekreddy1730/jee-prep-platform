/** Date/time formatting in the institute's time zone (India by default). */
export const TZ = process.env.NEXT_PUBLIC_TIME_ZONE || "Asia/Kolkata";

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso));
}

export const DEVICE_RULE: Record<string, string> = {
  any: "Phone, tablet or computer",
  pc_tablet: "Computer or tablet only",
  pc_only: "Computer only",
};

/** Value for <input type="datetime-local"> in the institute time zone. */
export function toLocalInput(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

/** Inverse of toLocalInput, for India (UTC+05:30, no daylight saving). */
export function fromLocalInput(value: string): string {
  const offset = TZ === "Asia/Kolkata" ? "+05:30" : "Z";
  return new Date(`${value}:00${offset}`).toISOString();
}

/** Today's date (YYYY-MM-DD) in the institute time zone. */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** "Thu, 5 Nov" for a YYYY-MM-DD date. */
export function fmtDay(date: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(date + "T00:00:00Z"));
}

/** "4:15 PM" for "16:15". */
export function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
