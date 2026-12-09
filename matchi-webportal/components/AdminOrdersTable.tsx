"use client";

import { useState } from "react";
import type { OrderItemRecord, OrderRecord, InvoiceRecord } from "@/lib/db";
import { withBasePath } from "@/lib/basePath";

type OrderWithItems = OrderRecord & {
  items: OrderItemRecord[];
  invoice: InvoiceRecord | null;
};

const STATUS_OPTIONS = ["new", "confirmed", "shipped", "cancelled"];

const STATUS_COLORS: Record<string, string> = {
  new: "bg-blue-100 text-blue-700",
  confirmed: "bg-amber-100 text-amber-700",
  shipped: "bg-green-100 text-green-700",
  cancelled: "bg-neutral-200 text-neutral-600",
};

export default function AdminOrdersTable({
  orders,
}: {
  orders: OrderWithItems[];
}) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const [localOrders, setLocalOrders] = useState(orders);

  async function updateStatus(orderId: number, status: string) {
    setLocalOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
    await fetch(withBasePath(`/api/orders/${orderId}/status`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  }

  function setInvoice(orderId: number, invoice: InvoiceRecord) {
    setLocalOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? { ...o, invoice, total: invoice.total, discount_percent: invoice.discount_percent, discount_amount: invoice.discount_amount }
          : o
      )
    );
  }

  if (localOrders.length === 0) {
    return <p className="text-neutral-500 text-sm">No orders yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {localOrders.map((order) => {
        const isOpen = expanded === order.id;
        return (
          <div
            key={order.id}
            className="border border-neutral-200 rounded-lg bg-white overflow-hidden"
          >
            <button
              onClick={() => setExpanded(isOpen ? null : order.id)}
              className="w-full flex items-center justify-between gap-4 px-4 py-3 text-left"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="font-medium text-sm">#{order.id}</span>
                <span className="text-sm text-neutral-700 truncate">
                  {order.company_name}
                </span>
                <span className="text-xs text-neutral-400 hidden sm:inline">
                  {order.contact_name} · {order.email}
                </span>
              </div>
              <div className="flex items-center gap-4 flex-shrink-0">
                <span className="text-xs text-neutral-400">
                  {new Date(order.created_at).toLocaleString()}
                </span>
                <span className="font-medium text-sm">
                  ${order.total.toFixed(2)}
                </span>
                {order.invoice && (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-purple-100 text-purple-700">
                    invoiced
                  </span>
                )}
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    STATUS_COLORS[order.status] || "bg-neutral-100"
                  }`}
                >
                  {order.status}
                </span>
              </div>
            </button>

            {isOpen && (
              <div className="border-t border-neutral-200 px-4 py-3 bg-neutral-50">
                <div className="grid sm:grid-cols-2 gap-4 mb-4 text-sm">
                  <div>
                    <div className="text-neutral-400 text-xs mb-1">Contact</div>
                    <div>{order.contact_name}</div>
                    <div>{order.email}</div>
                    {order.phone && <div>{order.phone}</div>}
                  </div>
                  <div>
                    <div className="text-neutral-400 text-xs mb-1">
                      Delivery Address
                    </div>
                    <div>{order.address || "—"}</div>
                    {order.delivery_estimate && (
                      <div className="text-neutral-500 text-xs mt-1">
                        Est. delivery: {new Date(order.delivery_estimate).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                </div>
                {order.notes && (
                  <div className="mb-4 text-sm">
                    <div className="text-neutral-400 text-xs mb-1">Notes</div>
                    <div>{order.notes}</div>
                  </div>
                )}

                <table className="w-full text-sm mb-4">
                  <thead>
                    <tr className="text-left text-neutral-400 text-xs">
                      <th className="pb-1">SKU</th>
                      <th className="pb-1">Product</th>
                      <th className="pb-1 text-right">Qty</th>
                      <th className="pb-1 text-right">Unit</th>
                      <th className="pb-1 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.id} className="border-t border-neutral-200">
                        <td className="py-1">{item.sku}</td>
                        <td className="py-1">{item.product_name}</td>
                        <td className="py-1 text-right">{item.quantity}</td>
                        <td className="py-1 text-right">
                          ${item.unit_price.toFixed(2)}
                        </td>
                        <td className="py-1 text-right">
                          ${item.line_total.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex items-center gap-2 mb-4">
                  <span className="text-xs text-neutral-400">Status:</span>
                  {STATUS_OPTIONS.map((status) => (
                    <button
                      key={status}
                      onClick={() => updateStatus(order.id, status)}
                      className={`text-xs px-2.5 py-1 rounded-full border ${
                        order.status === status
                          ? "border-neutral-900 bg-neutral-900 text-white"
                          : "border-neutral-300 text-neutral-600"
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>

                <InvoiceForm order={order} onInvoiced={(invoice) => setInvoice(order.id, invoice)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function InvoiceForm({
  order,
  onInvoiced,
}: {
  order: OrderWithItems;
  onInvoiced: (invoice: InvoiceRecord) => void;
}) {
  const [discountPercent, setDiscountPercent] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function handleSend() {
    setSending(true);
    setResult(null);
    try {
      const res = await fetch(withBasePath(`/api/orders/${order.id}/invoice`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          discountPercent: Number(discountPercent) || 0,
          discountAmount: Number(discountAmount) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult(data.error || "Failed to send invoice.");
        return;
      }
      onInvoiced(data.invoice);
      setResult(
        data.emailSent
          ? `Invoice sent to ${order.email}.`
          : `Invoice recorded but email failed to send: ${data.emailReason || "unknown error"}`
      );
    } catch {
      setResult("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="border-t border-neutral-200 pt-3">
      <div className="text-xs text-neutral-400 mb-2">
        Send invoice ({order.invoice ? "re-send" : "first send"}) — subtotal $
        {(order.subtotal ?? order.total).toFixed(2)}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="block text-xs text-neutral-500 mb-1">Discount %</label>
          <input
            type="number"
            min={0}
            max={100}
            value={discountPercent}
            onChange={(e) => setDiscountPercent(e.target.value)}
            className="w-24 border border-neutral-300 rounded-md px-2 py-1.5 text-sm"
            placeholder="0"
          />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 mb-1">Discount $</label>
          <input
            type="number"
            min={0}
            value={discountAmount}
            onChange={(e) => setDiscountAmount(e.target.value)}
            className="w-24 border border-neutral-300 rounded-md px-2 py-1.5 text-sm"
            placeholder="0"
          />
        </div>
        <button
          onClick={handleSend}
          disabled={sending}
          className="bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium disabled:opacity-50"
        >
          {sending ? "Sending..." : "Send Invoice"}
        </button>
      </div>
      {result && <p className="text-xs text-neutral-600 mt-2">{result}</p>}
    </div>
  );
}
