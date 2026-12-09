import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySessionToken, ADMIN_COOKIE_NAME } from "@/lib/auth";
import { getOrderWithItems, createInvoice } from "@/lib/db";
import { sendInvoiceEmail } from "@/lib/mailer";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const orderId = Number(id);
  const body = await req.json();
  const discountPercent = Math.max(0, Math.min(100, Number(body.discountPercent) || 0));
  const discountAmountInput = Math.max(0, Number(body.discountAmount) || 0);

  const result = await getOrderWithItems(orderId);
  if (!result) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }
  const { order, items } = result;
  const subtotal = order.subtotal ?? order.total;
  const percentDiscount = (subtotal * discountPercent) / 100;
  const discountAmount = Math.min(subtotal, percentDiscount + discountAmountInput);
  const total = Math.max(0, subtotal - discountAmount);

  const invoice = await createInvoice(
    orderId,
    subtotal,
    discountPercent,
    discountAmount,
    total,
    order.email
  );

  const emailResult = await sendInvoiceEmail(order, items, invoice);

  return NextResponse.json({
    invoice,
    emailSent: emailResult.sent,
    emailReason: emailResult.reason,
  });
}
