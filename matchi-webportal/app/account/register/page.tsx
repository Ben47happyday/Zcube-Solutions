"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { withBasePath } from "@/lib/basePath";

const RESEND_COOLDOWN_SECONDS = 45;

type Phase = "email" | "code" | "details";

export default function AccountRegisterPage() {
  const [phase, setPhase] = useState<Phase>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const router = useRouter();
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    };
  }, []);

  function startCooldown(seconds: number) {
    setCooldown(seconds);
    if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    cooldownTimer.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          if (cooldownTimer.current) clearInterval(cooldownTimer.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await fetch(withBasePath("/api/account/send-code"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    setSubmitting(false);
    if (res.ok) {
      setPhase("code");
      startCooldown(RESEND_COOLDOWN_SECONDS);
    } else {
      setError(data.error || "Something went wrong. Please try again.");
      if (typeof data.retryAfterSeconds === "number") {
        startCooldown(data.retryAfterSeconds);
      }
    }
  }

  async function handleResendCode() {
    if (cooldown > 0) return;
    setError(null);
    const res = await fetch(withBasePath("/api/account/send-code"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      startCooldown(RESEND_COOLDOWN_SECONDS);
    } else {
      setError(data.error || "Something went wrong. Please try again.");
      if (typeof data.retryAfterSeconds === "number") {
        startCooldown(data.retryAfterSeconds);
      }
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await fetch(withBasePath("/api/account/verify-code"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    const data = await res.json().catch(() => ({}));
    setSubmitting(false);
    if (res.ok) {
      setVerifiedToken(data.verifiedToken);
      setPhase("details");
    } else {
      setError(data.error || "Incorrect code. Please try again.");
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    const res = await fetch(withBasePath("/api/account/register"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, companyName, email, password, confirmPassword, verifiedToken }),
    });
    if (res.ok) {
      router.push("/account");
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-24">
      <h1 className="text-xl font-semibold mb-6 text-center">Create Account</h1>

      {phase === "email" && (
        <form onSubmit={handleSendCode} className="flex flex-col gap-3">
          <p className="text-sm text-neutral-500">
            Enter your email address and we&apos;ll send you a verification code.
          </p>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
            autoComplete="email"
            required
          />
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="bg-neutral-900 text-white px-4 py-2.5 rounded-md text-sm font-medium disabled:opacity-50"
          >
            {submitting ? "Sending..." : "Send code"}
          </button>
        </form>
      )}

      {phase === "code" && (
        <form onSubmit={handleVerifyCode} className="flex flex-col gap-3">
          <p className="text-sm text-neutral-500">
            We sent a 4-digit code to <strong>{email}</strong>. Enter it below.
          </p>
          <input
            type="text"
            inputMode="numeric"
            placeholder="4-digit code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="border border-neutral-300 rounded-md px-3 py-2 text-sm text-center text-lg tracking-widest"
            maxLength={4}
            required
          />
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={submitting || code.length !== 4}
            className="bg-neutral-900 text-white px-4 py-2.5 rounded-md text-sm font-medium disabled:opacity-50"
          >
            {submitting ? "Checking..." : "Verify code"}
          </button>
          <button
            type="button"
            onClick={handleResendCode}
            disabled={cooldown > 0}
            className="text-sm underline text-neutral-700 disabled:text-neutral-400 disabled:no-underline"
          >
            {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPhase("email");
              setCode("");
              setError(null);
            }}
            className="text-sm text-neutral-400"
          >
            Use a different email
          </button>
        </form>
      )}

      {phase === "details" && (
        <form onSubmit={handleCreateAccount} className="flex flex-col gap-3">
          <p className="text-sm text-green-700">Email verified — complete your account below.</p>
          <input
            type="text"
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
            autoComplete="name"
            required
          />
          <input
            type="text"
            placeholder="Company name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
            autoComplete="organization"
            required
          />
          <input
            type="password"
            placeholder="Password (min. 8 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <input
            type="password"
            placeholder="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="border border-neutral-300 rounded-md px-3 py-2 text-sm"
            autoComplete="new-password"
            minLength={8}
            required
          />
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="bg-neutral-900 text-white px-4 py-2.5 rounded-md text-sm font-medium disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create account"}
          </button>
        </form>
      )}

      <p className="text-sm text-neutral-500 text-center mt-4">
        Already have an account?{" "}
        <Link href="/account/login" className="underline text-neutral-700">
          Log in
        </Link>
      </p>
    </div>
  );
}
