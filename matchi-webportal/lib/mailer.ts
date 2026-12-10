import type { OrderInput, OrderRecord, OrderItemRecord, InvoiceRecord } from "@/lib/db";
import { getProductBySku } from "@/lib/products";

// Email clients fetch images directly, so the logo needs an absolute URL
// (unlike in-app usage, which can rely on next/image + basePath).
const SITE_URL = (process.env.SITE_URL || "https://www.zcube.com.au/solutions/matchihomeware").replace(/\/$/, "");
const LOGO_URL = `${SITE_URL}/matchi-homeware-logo.png`;

const BUSINESS_LEGAL_NAME = process.env.BUSINESS_LEGAL_NAME || "Matchi Homeware";
const BUSINESS_ABN = process.env.BUSINESS_ABN || "";
const BUSINESS_PHONE = process.env.BUSINESS_PHONE || "";
const BUSINESS_BANK_NAME = process.env.BUSINESS_BANK_NAME || "";
const BUSINESS_BSB = process.env.BUSINESS_BSB || "";
const BUSINESS_ACCOUNT_NUMBER = process.env.BUSINESS_ACCOUNT_NUMBER || "";
const BUSINESS_ACCOUNT_NAME = process.env.BUSINESS_ACCOUNT_NAME || BUSINESS_LEGAL_NAME;
// No GST/tax concept exists elsewhere in the app yet; defaults to 0 so the
// displayed Balance Due still matches the stored invoice.total exactly.
const TAX_RATE_PERCENT = Number(process.env.BUSINESS_TAX_RATE_PERCENT) || 0;

// Sends via Microsoft Graph's sendMail API (app-only OAuth2 client
// credentials) from an Azure AD app registration with Mail.Send permission
// on the sender mailbox — see MS_GRAPH_* in .env.example.

const GRAPH_TOKEN_URL =
  "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token";
const GRAPH_SEND_MAIL_URL =
  "https://graph.microsoft.com/v1.0/users/{sender}/sendMail";

function graphConfigured(): boolean {
  return Boolean(
    process.env.MS_GRAPH_TENANT_ID &&
      process.env.MS_GRAPH_CLIENT_ID &&
      process.env.MS_GRAPH_CLIENT_SECRET &&
      process.env.MS_GRAPH_SENDER_EMAIL
  );
}

async function getGraphToken(): Promise<string> {
  const url = GRAPH_TOKEN_URL.replace(
    "{tenant}",
    process.env.MS_GRAPH_TENANT_ID!
  );
  const body = new URLSearchParams({
    client_id: process.env.MS_GRAPH_CLIENT_ID!,
    client_secret: process.env.MS_GRAPH_CLIENT_SECRET!,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    throw new Error(`Graph token request failed: ${res.status}`);
  }
  const data = await res.json();
  return data.access_token as string;
}

function formatCurrency(n: number): string {
  return `$${n.toFixed(2)}`;
}

async function sendMail(
  to: string,
  subject: string,
  html: string,
  replyTo?: string
): Promise<{ sent: boolean; reason?: string }> {
  if (!graphConfigured()) {
    return { sent: false, reason: "Email not configured (MS_GRAPH_* env vars missing)" };
  }
  try {
    const token = await getGraphToken();
    const sender = process.env.MS_GRAPH_SENDER_EMAIL!;
    const url = GRAPH_SEND_MAIL_URL.replace("{sender}", encodeURIComponent(sender));
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          subject,
          body: { contentType: "HTML", content: html },
          toRecipients: [{ emailAddress: { address: to } }],
          ...(replyTo ? { replyTo: [{ emailAddress: { address: replyTo } }] } : {}),
        },
        saveToSentItems: "true",
      }),
    });
    if (!res.ok) {
      throw new Error(`Graph sendMail failed: ${res.status}`);
    }
    return { sent: true };
  } catch (err) {
    console.error("Failed to send email:", err);
    return { sent: false, reason: (err as Error).message };
  }
}

export async function sendOrderNotification(
  orderId: number,
  total: number,
  input: OrderInput
): Promise<{ sent: boolean; reason?: string }> {
  const notifyTo = process.env.NOTIFY_EMAIL;

  if (!notifyTo) {
    return { sent: false, reason: "NOTIFY_EMAIL is not set" };
  }

  const itemRows = input.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:6px 10px;border:1px solid #ddd;">${item.sku}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;">${item.productName}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${item.quantity}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${formatCurrency(item.unitPrice)}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${formatCurrency(item.unitPrice * item.quantity)}</td>
        </tr>`
    )
    .join("");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px;">
      <h2 style="margin-bottom:4px;">New Order #${orderId}</h2>
      <p style="color:#555;margin-top:0;">Placed ${new Date().toLocaleString()}</p>

      <h3>Customer</h3>
      <p>
        <strong>${input.companyName}</strong><br/>
        ${input.contactName}<br/>
        ${input.email}${input.phone ? ` · ${input.phone}` : ""}<br/>
        ${input.address ? `${input.address}<br/>` : ""}
      </p>
      ${input.notes ? `<p><strong>Notes:</strong> ${input.notes}</p>` : ""}

      <h3>Items</h3>
      <table style="border-collapse:collapse;width:100%;">
        <thead>
          <tr style="background:#f4f4f4;">
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:left;">SKU</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:left;">Product</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Qty</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Unit Price</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Line Total</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <p style="text-align:right;font-size:18px;margin-top:10px;"><strong>Total: ${formatCurrency(total)}</strong></p>
    </div>
  `;

  return sendMail(
    notifyTo,
    `New Order #${orderId} from ${input.companyName} — ${formatCurrency(total)}`,
    html,
    input.email
  );
}

export async function sendCustomerOrderConfirmation(
  orderId: number,
  total: number,
  deliveryEstimate: string,
  input: OrderInput
): Promise<{ sent: boolean; reason?: string }> {
  const itemRows = input.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:6px 10px;border:1px solid #ddd;">${item.productName}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${item.quantity}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${formatCurrency(item.unitPrice)}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${formatCurrency(item.unitPrice * item.quantity)}</td>
        </tr>`
    )
    .join("");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px;">
      <h2 style="margin-bottom:4px;">Thanks for your order, #${orderId}</h2>
      <p style="color:#555;margin-top:0;">
        Estimated delivery: ${new Date(deliveryEstimate).toLocaleDateString()}
      </p>
      <table style="border-collapse:collapse;width:100%;">
        <thead>
          <tr style="background:#f4f4f4;">
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:left;">Product</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Qty</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Unit Price</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Line Total</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <p style="text-align:right;font-size:18px;margin-top:10px;"><strong>Total: ${formatCurrency(total)}</strong></p>
      <p style="color:#555;">We'll follow up by email with any updates to your order.</p>
    </div>
  `;

  return sendMail(input.email, `Order Confirmation #${orderId} — ${formatCurrency(total)}`, html);
}

export async function sendInvoiceEmail(
  order: OrderRecord,
  items: OrderItemRecord[],
  invoice: InvoiceRecord
): Promise<{ sent: boolean; reason?: string }> {
  const invoiceNumber = `INV-${String(invoice.id).padStart(5, "0")}`;
  const invoiceDate = new Date(invoice.created_at).toLocaleDateString("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const itemRows = items
    .map((item) => {
      const sizeCm = getProductBySku(item.sku)?.sizeCm ?? "";
      return `<tr>
          <td style="padding:6px 10px;border:1px solid #ddd;">${item.sku}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;">${item.product_name}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;">${sizeCm}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${formatCurrency(item.unit_price)}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${item.quantity}</td>
          <td style="padding:6px 10px;border:1px solid #ddd;text-align:right;">${formatCurrency(item.line_total)}</td>
        </tr>`;
    })
    .join("");

  // Stubbed at zero until the app has real credit/tax/shipping concepts —
  // kept visible on the invoice to match the requested layout, and chosen
  // so Balance Due still equals the stored invoice.total exactly.
  const credit = 0;
  const subtotalLessDiscount = invoice.subtotal - invoice.discount_amount;
  const totalTax = (subtotalLessDiscount * TAX_RATE_PERCENT) / 100;
  const shipping = 0;
  const balanceDue = subtotalLessDiscount + totalTax + shipping - credit;

  const legalInfoLine = [
    BUSINESS_ABN ? `ABN ${BUSINESS_ABN}` : null,
    BUSINESS_PHONE || null,
  ]
    .filter(Boolean)
    .join(" · ");

  const paymentBlock =
    BUSINESS_BSB && BUSINESS_ACCOUNT_NUMBER
      ? `<div style="margin-top:24px;padding:12px 16px;background:#f4f4f4;border-radius:6px;">
          <p style="margin:0 0 4px;font-weight:bold;">Payment Instructions (Bank Transfer)</p>
          <p style="margin:0;color:#333;">
            ${BUSINESS_BANK_NAME ? `Bank: ${BUSINESS_BANK_NAME}<br/>` : ""}
            Account name: ${BUSINESS_ACCOUNT_NAME}<br/>
            BSB: ${BUSINESS_BSB}<br/>
            Account number: ${BUSINESS_ACCOUNT_NUMBER}<br/>
            Reference: ${invoiceNumber}
          </p>
        </div>`
      : "";

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 680px;">
      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        <tr>
          <td style="vertical-align:top;">
            <img src="${LOGO_URL}" alt="${BUSINESS_LEGAL_NAME}" height="48" style="height:48px;width:auto;" />
            <p style="margin:8px 0 0;color:#555;font-size:13px;">
              ${BUSINESS_LEGAL_NAME}${legalInfoLine ? `<br/>${legalInfoLine}` : ""}
            </p>
          </td>
          <td style="vertical-align:top;text-align:right;">
            <h2 style="margin:0;">INVOICE</h2>
            <p style="margin:4px 0 0;color:#555;font-size:13px;">
              Date: ${invoiceDate}<br/>
              Invoice #: ${invoiceNumber}<br/>
              Order #: ${order.id}
            </p>
          </td>
        </tr>
      </table>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        <tr>
          <td style="vertical-align:top;width:50%;padding-right:12px;">
            <p style="margin:0 0 4px;font-weight:bold;font-size:12px;color:#888;">BILL TO</p>
            <p style="margin:0;font-size:14px;">
              ${order.company_name}<br/>
              ${order.contact_name}<br/>
              ${order.email}${order.phone ? `<br/>${order.phone}` : ""}
            </p>
          </td>
          <td style="vertical-align:top;width:50%;">
            <p style="margin:0 0 4px;font-weight:bold;font-size:12px;color:#888;">SHIP TO</p>
            <p style="margin:0;font-size:14px;">
              ${order.company_name}<br/>
              ${order.address ? order.address.replace(/\n/g, "<br/>") : "—"}
            </p>
          </td>
        </tr>
      </table>

      <table style="border-collapse:collapse;width:100%;">
        <thead>
          <tr style="background:#f4f4f4;">
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:left;">SKU</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:left;">Product Name</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:left;">Size</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Price</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Order Units</th>
            <th style="padding:6px 10px;border:1px solid #ddd;text-align:right;">Total Price</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>

      <table style="width:100%;border-collapse:collapse;margin-top:12px;">
        <tr><td></td><td style="width:260px;font-size:14px;">
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:3px 0;color:#555;">SUBTOTAL</td><td style="padding:3px 0;text-align:right;">${formatCurrency(invoice.subtotal)}</td></tr>
            <tr><td style="padding:3px 0;color:#555;">DISCOUNT %</td><td style="padding:3px 0;text-align:right;">${invoice.discount_percent}%</td></tr>
            <tr><td style="padding:3px 0;color:#555;">SAVE AMOUNT</td><td style="padding:3px 0;text-align:right;">-${formatCurrency(invoice.discount_amount)}</td></tr>
            <tr><td style="padding:3px 0;color:#555;">SUBTOTAL LESS DISCOUNT</td><td style="padding:3px 0;text-align:right;">${formatCurrency(subtotalLessDiscount)}</td></tr>
            <tr><td style="padding:3px 0;color:#555;">CREDIT</td><td style="padding:3px 0;text-align:right;">-${formatCurrency(credit)}</td></tr>
            <tr><td style="padding:3px 0;color:#555;">TAX RATE</td><td style="padding:3px 0;text-align:right;">${TAX_RATE_PERCENT}%</td></tr>
            <tr><td style="padding:3px 0;color:#555;">TOTAL TAX</td><td style="padding:3px 0;text-align:right;">${formatCurrency(totalTax)}</td></tr>
            <tr><td style="padding:3px 0;color:#555;">SHIPPING/HANDLING</td><td style="padding:3px 0;text-align:right;">${formatCurrency(shipping)}</td></tr>
            <tr><td style="padding:8px 0 0;font-weight:bold;border-top:1px solid #ccc;">Balance Due</td><td style="padding:8px 0 0;text-align:right;font-weight:bold;border-top:1px solid #ccc;">${formatCurrency(balanceDue)}</td></tr>
          </table>
        </td></tr>
      </table>

      ${paymentBlock}
    </div>
  `;

  return sendMail(invoice.sent_to, `${invoiceNumber} from ${BUSINESS_LEGAL_NAME} — ${formatCurrency(balanceDue)}`, html);
}

export async function sendVerificationEmail(
  email: string,
  name: string,
  token: string
): Promise<{ sent: boolean; reason?: string }> {
  const verifyUrl = `${SITE_URL}/api/account/verify?token=${encodeURIComponent(token)}`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px;">
      <img src="${LOGO_URL}" alt="${BUSINESS_LEGAL_NAME}" height="40" style="height:40px;width:auto;margin-bottom:16px;" />
      <h2 style="margin-bottom:4px;">Verify your email</h2>
      <p style="color:#555;">
        Hi ${name}, thanks for creating a wholesale account with ${BUSINESS_LEGAL_NAME}.
        Please confirm your email address to activate your account:
      </p>
      <p style="margin:24px 0;">
        <a href="${verifyUrl}" style="background:#171717;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;">
          Verify my email
        </a>
      </p>
      <p style="color:#888;font-size:13px;">
        This link expires in 48 hours. If the button doesn't work, copy and paste this URL:<br/>
        <span style="word-break:break-all;">${verifyUrl}</span>
      </p>
      <p style="color:#888;font-size:13px;">
        If you didn't create this account, you can safely ignore this email.
      </p>
    </div>
  `;

  return sendMail(email, `Verify your email for ${BUSINESS_LEGAL_NAME} Wholesale`, html);
}
