import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyUserSessionToken, USER_COOKIE_NAME } from "@/lib/auth";
import { listOrdersForUser, getOrderItems, getInvoicesForOrders } from "@/lib/db";

export async function GET() {
  const cookieStore = await cookies();
  const userId = verifyUserSessionToken(cookieStore.get(USER_COOKIE_NAME)?.value);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orders = await listOrdersForUser(userId);
  const invoices = await getInvoicesForOrders(orders.map((o) => o.id));
  const withItems = await Promise.all(
    orders.map(async (order) => ({
      ...order,
      items: await getOrderItems(order.id),
      invoice: invoices[order.id] ?? null,
    }))
  );

  return NextResponse.json({ orders: withItems });
}
