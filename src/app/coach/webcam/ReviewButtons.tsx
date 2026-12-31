"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { api } from "@/lib/client-api";

export function ReviewButtons({ id, current }: { id: number; current: string | null }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function review(verdict: "ok" | "suspicious") {
    setBusy(true);
    try {
      await api(`/api/coach/webcam/${id}/review`, { method: "POST", json: { verdict, note } });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 space-y-2">
      <Input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Review note" />
      <div className="flex gap-2">
        <Button variant={current === "ok" ? "ok" : "secondary"} disabled={busy} onClick={() => review("ok")}>
          Looks fine
        </Button>
        <Button variant={current === "suspicious" ? "danger" : "secondary"} disabled={busy} onClick={() => review("suspicious")}>
          Suspicious
        </Button>
      </div>
    </div>
  );
}
