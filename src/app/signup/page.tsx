import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isMultiUserAuth } from "@/lib/auth/mode";
import { isDemoMode } from "@/lib/demo-mode";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  if (isDemoMode() || !isMultiUserAuth()) redirect("/login");
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="card w-full max-w-md space-y-5 p-6">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-extrabold">Create student account</h1>
          <p className="text-sm text-muted">Sign up with your email and password to start practising.</p>
        </div>
        <SignupForm />
      </div>
    </main>
  );
}
