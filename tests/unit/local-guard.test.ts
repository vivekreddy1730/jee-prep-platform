import { describe, expect, it } from "vitest";
import { assertLocalSupabaseUrl } from "../helpers/assert-local-supabase";

describe("assertLocalSupabaseUrl safeguard", () => {
  it("allows empty, localhost, 127.0.0.1, and ::1", () => {
    expect(assertLocalSupabaseUrl("")).toBe(false);
    expect(assertLocalSupabaseUrl("http://127.0.0.1:54321")).toBe(true);
    expect(assertLocalSupabaseUrl("http://localhost:54321")).toBe(true);
    expect(assertLocalSupabaseUrl("http://[::1]:54321")).toBe(true);
  });

  it("throws immediately for remote or malformed URLs", () => {
    expect(() => assertLocalSupabaseUrl("https://example.supabase.co")).toThrow(/SAFETY ABORT/);
    expect(() => assertLocalSupabaseUrl("https://prod.example.com")).toThrow(/SAFETY ABORT/);
    expect(() => assertLocalSupabaseUrl("not-a-url")).toThrow(/not a valid URL/);
  });
});
