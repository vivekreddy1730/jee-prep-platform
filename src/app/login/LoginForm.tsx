"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { messageFor } from "@/lib/messages";

export function LoginForm() {
  const router = useRouter();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: login.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(messageFor(data.error?.code, data.error?.message));
        return;
      }
      router.replace(data.home);
    } catch {
      setError(messageFor("NETWORK"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && <Alert kind="error">{error}</Alert>}
      <Field id="login" label="User ID">
        <Input id="login" name="login" autoComplete="username" autoCapitalize="none" required value={login} onChange={(e) => setLogin(e.target.value)} />
      </Field>
      <Field id="password" label="Password">
        <div className="flex gap-2">
          <Input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button variant="secondary" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"}>
            {show ? "Hide" : "Show"}
          </Button>
        </div>
      </Field>
      <Button type="submit" className="w-full" disabled={busy || !login || !password}>
        {busy ? "Signing in…" : "Start studying →"}
      </Button>
      <p className="text-center text-xs text-muted">You stay signed in on this device for 90 days.</p>
    </form>
  );
}
