"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { withBasePath } from "@/lib/basePath";

const VERIFIED_MESSAGES: Record<string, { text: string; isError: boolean }> = {
  ok: { text: "Email verified — you can now log in.", isError: false },
  expired: {
    text: "That verification link has expired. Enter your email below and request a new one.",
    isError: true,
  },
  invalid: {
    text: "That verification link is invalid. Enter your email below and request a new one.",
    isError: true,
  },
};

export default function AccountLoginPage() {
  return (
    <Suspense fallback={null}>
      <AccountLoginForm />
    </Suspense>
  );
}

function AccountLoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const verifiedParam = searchParams.get("verified");
  const verifiedMessage = verifiedParam ? VERIFIED_MESSAGES[verifiedParam] : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setUnverified(false);
    setResendStatus(null);
    const res = await fetch(withBasePath("/api/account/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) {
      router.push("/account");
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Incorrect email or password.");
      setUnverified(Boolean(data.unverified));
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setResendStatus("Sending...");
    const res = await fetch(withBasePath("/api/account/resend-verification"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    setResendStatus(data.message || "If that account needs verification, a new link has been sent.");
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-24">
      <h1 className="text-xl font-semibold mb-6 text-center">Log In</h1>
      {verifiedMessage && (
        <p className={`text-sm mb-4 text-center ${verifiedMessage.isError ? "text-red-600" : "text-green-700"}`}>
          {verifiedMessage.text}
        </p>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
          autoComplete="email"
          required
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
          autoComplete="current-password"
          required
        />
        {error && <p className="text-red-600 text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="bg-neutral-900 text-white px-4 py-2.5 rounded-md text-sm font-medium disabled:opacity-50"
        >
          {submitting ? "Checking..." : "Log in"}
        </button>
      </form>

      {unverified && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={handleResend}
            className="text-sm underline text-neutral-700"
          >
            Resend verification email
          </button>
          {resendStatus && <p className="text-xs text-neutral-500 mt-2">{resendStatus}</p>}
        </div>
      )}

      <p className="text-sm text-neutral-500 text-center mt-4">
        No account?{" "}
        <Link href="/account/register" className="underline text-neutral-700">
          Create one
        </Link>
      </p>
    </div>
  );
}
