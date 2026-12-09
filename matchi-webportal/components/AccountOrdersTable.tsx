import type { OrderItemRecord, OrderRecord, InvoiceRecord } from "@/lib/db";

type OrderWithItems = OrderRecord & {
  items: OrderItemRecord[];
  invoice: InvoiceRecord | null;
};

const STATUS_COLORS: Record<string, string> = {
  new: "bg-blue-100 text-blue-700",
  confirmed: "bg-amber-100 text-amber-700",
  shipped: "bg-green-100 text-green-700",
  cancelled: "bg-neutral-200 text-neutral-600",
};

export default function AccountOrdersTable({ orders }: { orders: OrderWithItems[] }) {
  if (orders.length === 0) {
    return <p className="text-neutral-500 text-sm">You haven&apos;t placed any orders yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {orders.map((order) => (
        <div key={order.id} className="border border-neutral-200 rounded-lg bg-white p-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <span className="font-medium text-sm">Order #{order.id}</span>
              <span className="text-xs text-neutral-400 ml-2">
                {new Date(order.created_at).toLocaleDateString()}
              </span>
            </div>
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                STATUS_COLORS[order.status] || "bg-neutral-100"
              }`}
            >
              {order.status}
            </span>
          </div>

          <table className="w-full text-sm mb-3">
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id} className="border-t border-neutral-200">
                  <td className="py-1">{item.product_name}</td>
                  <td className="py-1 text-right">× {item.quantity}</td>
                  <td className="py-1 text-right">${item.line_total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm border-t border-neutral-200 pt-3">
            <div className="text-neutral-500">
              {order.delivery_estimate && (
                <span>
                  Estimated delivery: {new Date(order.delivery_estimate).toLocaleDateString()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {order.invoice && order.discount_amount > 0 && (
                <span className="text-neutral-500">
                  Discount applied: -${order.discount_amount.toFixed(2)}
                </span>
              )}
              <span className="font-semibold">Total: ${order.total.toFixed(2)}</span>
            </div>
          </div>
          {order.invoice && (
            <p className="text-xs text-purple-700 mt-2">
              Invoice sent to {order.invoice.sent_to} on{" "}
              {new Date(order.invoice.created_at).toLocaleDateString()}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
