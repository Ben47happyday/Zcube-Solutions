"use client";

import { useState } from "react";
import Link from "next/link";
import { withBasePath } from "@/lib/basePath";

export default function AccountRegisterPage() {
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [registered, setRegistered] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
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
      body: JSON.stringify({ name, companyName, email, password, confirmPassword }),
    });
    if (res.ok) {
      setRegistered(true);
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  if (registered) {
    return (
      <div className="mx-auto max-w-sm px-4 py-24 text-center">
        <h1 className="text-xl font-semibold mb-3">Check your email</h1>
        <p className="text-sm text-neutral-600">
          We&apos;ve sent a verification link to <strong>{email}</strong>. Click it
          to activate your account before logging in.
        </p>
        <Link href="/account/login" className="underline text-neutral-700 text-sm mt-6 inline-block">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm px-4 py-24">
      <h1 className="text-xl font-semibold mb-6 text-center">Create Account</h1>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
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
      <p className="text-sm text-neutral-500 text-center mt-4">
        Already have an account?{" "}
        <Link href="/account/login" className="underline text-neutral-700">
          Log in
        </Link>
      </p>
    </div>
  );
}
