import { NextRequest, NextResponse } from "next/server";
import { verifyEmailByToken } from "@/lib/db";
import { withBasePath } from "@/lib/basePath";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  const result = token ? await verifyEmailByToken(token) : "invalid";

  const redirectUrl = new URL(withBasePath("/account/login"), req.url);
  redirectUrl.searchParams.set("verified", result);
  return NextResponse.redirect(redirectUrl);
}
