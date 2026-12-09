import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyUserSessionToken, USER_COOKIE_NAME } from "@/lib/auth";
import { getUserById, listOrdersForUser, getOrderItems, getInvoicesForOrders } from "@/lib/db";
import AccountOrdersTable from "@/components/AccountOrdersTable";
import LogoutButton from "@/components/LogoutButton";

export default async function AccountPage() {
  const cookieStore = await cookies();
  const userId = verifyUserSessionToken(cookieStore.get(USER_COOKIE_NAME)?.value);
  if (!userId) {
    redirect("/account/login");
  }

  const user = await getUserById(userId);
  if (!user) {
    redirect("/account/login");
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold">My Orders</h1>
          <p className="text-sm text-neutral-500">{user.name} · {user.email}</p>
        </div>
        <LogoutButton logoutUrl="/api/account/logout" redirectUrl="/account/login" />
      </div>
      <AccountOrdersTable orders={withItems} />
    </div>
  );
}
