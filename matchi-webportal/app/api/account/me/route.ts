import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyUserSessionToken, USER_COOKIE_NAME } from "@/lib/auth";
import { getUserById } from "@/lib/db";

export async function GET() {
  const cookieStore = await cookies();
  const userId = verifyUserSessionToken(cookieStore.get(USER_COOKIE_NAME)?.value);
  if (!userId) {
    return NextResponse.json({ authenticated: false });
  }

  const user = await getUserById(userId);
  if (!user) {
    return NextResponse.json({ authenticated: false });
  }

  return NextResponse.json({
    authenticated: true,
    name: user.name,
    companyName: user.company_name,
    email: user.email,
  });
}
