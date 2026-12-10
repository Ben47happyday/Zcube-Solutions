import { NextRequest, NextResponse } from "next/server";
import { getUserByEmail, regenerateVerificationToken } from "@/lib/db";
import { sendVerificationEmail } from "@/lib/mailer";

// Always responds with the same generic message regardless of whether the
// email exists or is already verified, to avoid leaking account existence.
export async function POST(req: NextRequest) {
  const body = await req.json();
  const email = String(body.email || "").trim();

  if (email) {
    const user = await getUserByEmail(email);
    if (user && !user.email_verified) {
      const regenerated = await regenerateVerificationToken(user.id);
      if (regenerated) {
        await sendVerificationEmail(user.email, user.name, regenerated.token);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    message: "If an account exists for that email and isn't verified yet, a new verification link has been sent.",
  });
}
