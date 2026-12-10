import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySessionToken, ADMIN_COOKIE_NAME } from "@/lib/auth";
import {
  listOrders,
  getOrderItems,
  getInvoicesForOrders,
  getAnalyticsSummary,
  getAccountStats,
  listUsers,
} from "@/lib/db";
import AdminOrdersTable from "@/components/AdminOrdersTable";
import AdminAnalyticsPanel from "@/components/AdminAnalyticsPanel";
import AdminAccountsPanel from "@/components/AdminAccountsPanel";
import LogoutButton from "@/components/LogoutButton";

export default async function AdminPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    redirect("/adminportal/login");
  }

  const [orders, summary, accountStats, accounts] = await Promise.all([
    listOrders(),
    getAnalyticsSummary(30),
    getAccountStats(),
    listUsers(),
  ]);
  const invoices = await getInvoicesForOrders(orders.map((o) => o.id));
  const withItems = await Promise.all(
    orders.map(async (order) => ({
      ...order,
      items: await getOrderItems(order.id),
      invoice: invoices[order.id] ?? null,
    }))
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold">Admin Portal</h1>
        <LogoutButton logoutUrl="/api/admin/logout" redirectUrl="/adminportal/login" />
      </div>

      <section className="mb-10">
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wide mb-3">
          Traffic & Activity (last 30 days)
        </h2>
        <AdminAnalyticsPanel summary={summary} />
      </section>

      <section className="mb-10">
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wide mb-3">
          Customer Accounts
        </h2>
        <AdminAccountsPanel stats={accountStats} accounts={accounts} />
      </section>

      <section>
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wide mb-3">
          Orders
        </h2>
        <AdminOrdersTable orders={withItems} />
      </section>
    </div>
  );
}
