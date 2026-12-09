import { NextRequest, NextResponse } from "next/server";
import { recordPageView } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const path = String(body.path || "").slice(0, 500);
    const sku = body.sku ? String(body.sku).slice(0, 100) : null;
    if (!path) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    await recordPageView(path, sku);
  } catch {
    // Analytics is best-effort; never surface a tracking failure to the visitor.
  }
  return NextResponse.json({ ok: true });
}
