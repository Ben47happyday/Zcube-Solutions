import { NextRequest, NextResponse } from "next/server";
import { getUserByEmail, type UserRecord } from "@/lib/db";
import { verifyPassword, makeUserSessionToken, USER_COOKIE_NAME } from "@/lib/auth";
import { BASE_PATH } from "@/lib/basePath";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const email = String(body.email || "").trim();
  const password = String(body.password || "");

  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  let user: UserRecord | null;
  try {
    user = await getUserByEmail(email);
  } catch (err) {
    console.error("Login lookup failed:", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  if (!user || !verifyPassword(password, user.password_hash)) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  if (!user.email_verified) {
    return NextResponse.json(
      {
        error: "Please verify your email address before logging in. Check your inbox for the verification link.",
        unverified: true,
      },
      { status: 403 }
    );
  }

  const token = makeUserSessionToken(user.id);
  const res = NextResponse.json({ ok: true, name: user.name });
  res.cookies.set(USER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: BASE_PATH || "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
