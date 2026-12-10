import { NextRequest, NextResponse } from "next/server";
import { getUserByEmail, issueVerificationCode } from "@/lib/db";
import { sendVerificationCodeEmail } from "@/lib/mailer";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const email = String(body.email || "").trim();

  if (!email) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  const existing = await getUserByEmail(email);
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const result = await issueVerificationCode(email);
  if ("error" in result) {
    return NextResponse.json(
      {
        error: `Please wait ${result.retryAfterSeconds}s before requesting another code.`,
        retryAfterSeconds: result.retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  const emailResult = await sendVerificationCodeEmail(email, result.code);
  return NextResponse.json({ ok: true, emailSent: emailResult.sent, emailReason: emailResult.reason });
}
