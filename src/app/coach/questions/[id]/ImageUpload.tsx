"use client";
/** Upload a figure and get a link to paste into the question's image field (stored in the public question-images bucket). */
import { useState } from "react";
import { Button } from "@/components/ui";

export function ImageUpload() {
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload(f: File) {
    setBusy(true);
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/uploads/image", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Upload failed");
      setUrl(body.publicUrl);
      await navigator.clipboard?.writeText(body.publicUrl).catch(() => undefined);
      setMsg("Uploaded. The link is copied: paste it into the image link field below.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded-lg border border-line bg-surface p-3">
      <summary className="cursor-pointer text-sm font-medium">Upload a figure (PNG/JPEG/WebP, under 1 MB)</summary>
      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} className="mt-2 block text-sm" />
      {url && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <code className="break-all rounded bg-bg px-2 py-1">{url}</code>
          <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(url)}>
            Copy
          </Button>
        </div>
      )}
      {msg && (
        <p role="status" className="mt-1 text-sm text-muted">
          {msg}
        </p>
      )}
    </details>
  );
}
