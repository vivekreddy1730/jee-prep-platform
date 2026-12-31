import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Public: server time (for the clock check) and a ~500 KB payload for the download-speed test (?size=500). */
export async function GET(req: Request) {
  const size = Math.min(1000, Math.max(0, Number(new URL(req.url).searchParams.get("size") ?? 0) || 0));
  if (size > 0) {
    // Random bytes so compression cannot fake the speed.
    const buf = new Uint8Array(size * 1024);
    for (let i = 0; i < buf.length; i += 65536) crypto.getRandomValues(buf.subarray(i, Math.min(i + 65536, buf.length)));
    return new Response(buf, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    { serverNow: new Date().toISOString(), minBrowser: { chrome: 100, edge: 100, firefox: 100, safari: 16, samsung: 20 } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
