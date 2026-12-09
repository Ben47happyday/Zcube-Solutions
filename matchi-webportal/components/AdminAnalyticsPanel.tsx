import type { AnalyticsSummary } from "@/lib/db";

export default function AdminAnalyticsPanel({ summary }: { summary: AnalyticsSummary }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid sm:grid-cols-4 gap-4">
        <StatCard label="Page views (30d)" value={summary.totalViews} />
        <StatCard label="Orders (30d)" value={summary.totalOrders} />
        <StatCard label="Revenue (30d)" value={`$${summary.totalRevenue.toFixed(2)}`} />
        <StatCard label="Actual revenue (30d)" value={`$${summary.actualRevenue.toFixed(2)}`} />
      </div>

      <div className="grid sm:grid-cols-2 gap-6">
        <ListCard
          title="Most visited pages"
          rows={summary.topPaths.map((p) => ({ label: p.path, value: p.views }))}
          emptyText="No traffic recorded yet."
        />
        <ListCard
          title="Most viewed products"
          rows={summary.topViewedProducts.map((p) => ({ label: p.sku, value: p.views }))}
          emptyText="No product views recorded yet."
        />
      </div>

      <ListCard
        title="Best selling products (by quantity ordered)"
        rows={summary.topOrderedProducts.map((p) => ({
          label: `${p.product_name} (${p.sku})`,
          value: p.quantity,
        }))}
        emptyText="No orders yet."
      />
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="border border-neutral-200 rounded-lg bg-white p-4">
      <div className="text-xs text-neutral-400 mb-1">{label}</div>
      <div className="text-2xl font-semibold">{value}</div>
    </div>
  );
}

function ListCard({
  title,
  rows,
  emptyText,
}: {
  title: string;
  rows: { label: string; value: number }[];
  emptyText: string;
}) {
  return (
    <div className="border border-neutral-200 rounded-lg bg-white p-4">
      <h3 className="font-medium text-sm mb-3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-neutral-400 text-sm">{emptyText}</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {rows.map((row, i) => (
            <div key={i} className="flex items-center justify-between text-sm gap-2">
              <span className="truncate text-neutral-700">{row.label}</span>
              <span className="font-medium flex-shrink-0">{row.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
