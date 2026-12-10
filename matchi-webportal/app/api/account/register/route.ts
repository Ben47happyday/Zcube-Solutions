import { NextRequest, NextResponse } from "next/server";
import { createUser, getUserByEmail } from "@/lib/db";
import {
  hashPassword,
  verifyEmailVerifiedToken,
  makeUserSessionToken,
  USER_COOKIE_NAME,
} from "@/lib/auth";
import { BASE_PATH } from "@/lib/basePath";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const email = String(body.email || "").trim();
  const name = String(body.name || "").trim();
  const companyName = String(body.companyName || "").trim();
  const password = String(body.password || "");
  const confirmPassword = String(body.confirmPassword || "");
  const verifiedToken = String(body.verifiedToken || "");

  if (!email || !name || !companyName || !password || !confirmPassword) {
    return NextResponse.json(
      { error: "Name, company name, email, and password are required." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }
  if (password !== confirmPassword) {
    return NextResponse.json(
      { error: "Passwords do not match." },
      { status: 400 }
    );
  }

  // The account-creation endpoint itself enforces verification — a valid,
  // unexpired proof that THIS email just passed the code-verification step
  // (see /api/account/verify-code) is required, not just a UI-level gate.
  if (!verifyEmailVerifiedToken(verifiedToken, email)) {
    return NextResponse.json(
      { error: "Please verify your email address first." },
      { status: 403 }
    );
  }

  const existing = await getUserByEmail(email);
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const user = await createUser(email, name, hashPassword(password), companyName);
  const token = makeUserSessionToken(user.id);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(USER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: BASE_PATH || "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
