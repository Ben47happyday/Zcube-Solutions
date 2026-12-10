import { NextRequest, NextResponse } from "next/server";
import { checkVerificationCode } from "@/lib/db";
import { makeEmailVerifiedToken } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const email = String(body.email || "").trim();
  const code = String(body.code || "").trim();

  if (!email || !code) {
    return NextResponse.json({ error: "Email and code are required." }, { status: 400 });
  }

  const result = await checkVerificationCode(email, code);
  if (result === "invalid") {
    return NextResponse.json({ error: "Incorrect code. Please try again." }, { status: 400 });
  }
  if (result === "expired") {
    return NextResponse.json(
      { error: "That code has expired. Please request a new one.", expired: true },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, verifiedToken: makeEmailVerifiedToken(email) });
}
