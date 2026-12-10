import { Pool, types } from "pg";

// pg returns NUMERIC columns as strings by default (to avoid silent
// precision loss); this app's amounts fit safely in a JS number, so parse
// them back to numbers to match the shape the UI expects.
types.setTypeParser(types.builtins.NUMERIC, (value: string) => parseFloat(value));

// Orders live in their own "matchihomeware" schema so this app can share a
// Postgres instance with other apps/schemas without colliding.
const SCHEMA = "matchihomeware";

declare global {
  var __heymatPool: Pool | undefined;
  var __heymatSchemaReady: Promise<void> | undefined;
}

function getPool(): Pool {
  if (!global.__heymatPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set");
    }
    global.__heymatPool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
    });
  }
  return global.__heymatPool;
}

async function ensureSchema(): Promise<void> {
  if (!global.__heymatSchemaReady) {
    global.__heymatSchemaReady = (async () => {
      const pool = getPool();
      await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS ${SCHEMA}.users (
          id SERIAL PRIMARY KEY,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL
        );

        ALTER TABLE ${SCHEMA}.users ADD COLUMN IF NOT EXISTS company_name TEXT NOT NULL DEFAULT '';
        ALTER TABLE ${SCHEMA}.users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true;
        ALTER TABLE ${SCHEMA}.users ALTER COLUMN email_verified SET DEFAULT true;
        -- Accounts are now only ever created after their email is verified
        -- (see email_verification_codes below), so there is no more
        -- "exists but unverified" state to track on this table. Any rows
        -- left over from the short-lived link-based flow are backfilled.
        UPDATE ${SCHEMA}.users SET email_verified = true WHERE email_verified = false;

        CREATE TABLE IF NOT EXISTS ${SCHEMA}.email_verification_codes (
          email TEXT PRIMARY KEY,
          code TEXT NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL,
          last_sent_at TIMESTAMPTZ NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS ${SCHEMA}.orders (
          id SERIAL PRIMARY KEY,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          company_name TEXT NOT NULL,
          contact_name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT,
          address TEXT,
          notes TEXT,
          total NUMERIC NOT NULL,
          status TEXT NOT NULL DEFAULT 'new'
        );

        CREATE TABLE IF NOT EXISTS ${SCHEMA}.order_items (
          id SERIAL PRIMARY KEY,
          order_id INTEGER NOT NULL REFERENCES ${SCHEMA}.orders(id),
          sku TEXT NOT NULL,
          product_name TEXT NOT NULL,
          unit_price NUMERIC NOT NULL,
          quantity INTEGER NOT NULL,
          line_total NUMERIC NOT NULL
        );

        ALTER TABLE ${SCHEMA}.orders ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES ${SCHEMA}.users(id);
        ALTER TABLE ${SCHEMA}.orders ADD COLUMN IF NOT EXISTS subtotal NUMERIC;
        ALTER TABLE ${SCHEMA}.orders ADD COLUMN IF NOT EXISTS discount_percent NUMERIC NOT NULL DEFAULT 0;
        ALTER TABLE ${SCHEMA}.orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC NOT NULL DEFAULT 0;
        ALTER TABLE ${SCHEMA}.orders ADD COLUMN IF NOT EXISTS delivery_estimate TIMESTAMPTZ;

        CREATE TABLE IF NOT EXISTS ${SCHEMA}.invoices (
          id SERIAL PRIMARY KEY,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          order_id INTEGER NOT NULL REFERENCES ${SCHEMA}.orders(id),
          subtotal NUMERIC NOT NULL,
          discount_percent NUMERIC NOT NULL DEFAULT 0,
          discount_amount NUMERIC NOT NULL DEFAULT 0,
          total NUMERIC NOT NULL,
          sent_to TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ${SCHEMA}.page_views (
          id SERIAL PRIMARY KEY,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          path TEXT NOT NULL,
          product_sku TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_page_views_created_at ON ${SCHEMA}.page_views (created_at);
      `);
    })();
  }
  return global.__heymatSchemaReady;
}

export type OrderItemInput = {
  sku: string;
  productName: string;
  unitPrice: number;
  quantity: number;
};

export type OrderInput = {
  companyName: string;
  contactName: string;
  email: string;
  phone?: string;
  address?: string;
  notes?: string;
  items: OrderItemInput[];
  userId?: number;
};

export type OrderRecord = {
  id: number;
  created_at: string;
  company_name: string;
  contact_name: string;
  email: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  total: number;
  subtotal: number | null;
  discount_percent: number;
  discount_amount: number;
  delivery_estimate: string | null;
  status: string;
  user_id: number | null;
};

export type InvoiceRecord = {
  id: number;
  created_at: string;
  order_id: number;
  subtotal: number;
  discount_percent: number;
  discount_amount: number;
  total: number;
  sent_to: string;
};

export type UserRecord = {
  id: number;
  created_at: string;
  email: string;
  name: string;
  password_hash: string;
  company_name: string;
  email_verified: boolean;
};

const VERIFICATION_CODE_TTL_MINUTES = 15;
const VERIFICATION_CODE_RESEND_SECONDS = 45;

function newVerificationCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export async function issueVerificationCode(
  email: string
): Promise<{ code: string } | { error: "rate_limited"; retryAfterSeconds: number }> {
  await ensureSchema();
  const pool = getPool();
  const normalizedEmail = email.toLowerCase();

  const existing = await pool.query(
    `SELECT last_sent_at FROM ${SCHEMA}.email_verification_codes WHERE email = $1`,
    [normalizedEmail]
  );
  const lastSentAt = existing.rows[0]?.last_sent_at as string | undefined;
  if (lastSentAt) {
    const elapsedSeconds = (Date.now() - new Date(lastSentAt).getTime()) / 1000;
    if (elapsedSeconds < VERIFICATION_CODE_RESEND_SECONDS) {
      return {
        error: "rate_limited",
        retryAfterSeconds: Math.ceil(VERIFICATION_CODE_RESEND_SECONDS - elapsedSeconds),
      };
    }
  }

  const code = newVerificationCode();
  const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MINUTES * 60 * 1000);
  await pool.query(
    `INSERT INTO ${SCHEMA}.email_verification_codes (email, code, expires_at, last_sent_at, attempts)
     VALUES ($1, $2, $3, now(), 0)
     ON CONFLICT (email) DO UPDATE
       SET code = $2, expires_at = $3, last_sent_at = now(), attempts = 0`,
    [normalizedEmail, code, expiresAt.toISOString()]
  );
  return { code };
}

export async function checkVerificationCode(
  email: string,
  code: string
): Promise<"ok" | "expired" | "invalid"> {
  await ensureSchema();
  const pool = getPool();
  const normalizedEmail = email.toLowerCase();

  const result = await pool.query(
    `SELECT code, expires_at, attempts FROM ${SCHEMA}.email_verification_codes WHERE email = $1`,
    [normalizedEmail]
  );
  const row = result.rows[0] as { code: string; expires_at: string; attempts: number } | undefined;
  if (!row) return "invalid";
  if (new Date(row.expires_at).getTime() < Date.now()) return "expired";
  if (row.attempts >= 10) return "expired"; // force a resend rather than allow indefinite guessing

  if (row.code !== code) {
    await pool.query(
      `UPDATE ${SCHEMA}.email_verification_codes SET attempts = attempts + 1 WHERE email = $1`,
      [normalizedEmail]
    );
    return "invalid";
  }

  await pool.query(`DELETE FROM ${SCHEMA}.email_verification_codes WHERE email = $1`, [
    normalizedEmail,
  ]);
  return "ok";
}

// Orders typically arrive and are produced within a few business days;
// this is a simple fixed estimate shown to customers, not a live carrier quote.
const DELIVERY_ESTIMATE_DAYS = 10;

export type OrderItemRecord = {
  id: number;
  order_id: number;
  sku: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
};

export async function createOrder(
  input: OrderInput
): Promise<{ id: number; total: number; deliveryEstimate: string }> {
  await ensureSchema();
  const pool = getPool();
  const total = input.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  const deliveryEstimate = new Date();
  deliveryEstimate.setDate(deliveryEstimate.getDate() + DELIVERY_ESTIMATE_DAYS);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const orderResult = await client.query(
      `INSERT INTO ${SCHEMA}.orders
         (company_name, contact_name, email, phone, address, notes, total, subtotal, status, user_id, delivery_estimate)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 'new', $8, $9)
       RETURNING id`,
      [
        input.companyName,
        input.contactName,
        input.email,
        input.phone ?? null,
        input.address ?? null,
        input.notes ?? null,
        total,
        input.userId ?? null,
        deliveryEstimate.toISOString(),
      ]
    );
    const orderId = orderResult.rows[0].id as number;

    for (const item of input.items) {
      await client.query(
        `INSERT INTO ${SCHEMA}.order_items
           (order_id, sku, product_name, unit_price, quantity, line_total)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          orderId,
          item.sku,
          item.productName,
          item.unitPrice,
          item.quantity,
          item.unitPrice * item.quantity,
        ]
      );
    }

    await client.query("COMMIT");
    return { id: orderId, total, deliveryEstimate: deliveryEstimate.toISOString() };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listOrders(): Promise<OrderRecord[]> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM ${SCHEMA}.orders ORDER BY created_at DESC`
  );
  return result.rows as OrderRecord[];
}

export async function getOrderItems(
  orderId: number
): Promise<OrderItemRecord[]> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM ${SCHEMA}.order_items WHERE order_id = $1 ORDER BY id ASC`,
    [orderId]
  );
  return result.rows as OrderItemRecord[];
}

export async function getOrderWithItems(orderId: number) {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM ${SCHEMA}.orders WHERE id = $1`,
    [orderId]
  );
  const order = result.rows[0] as OrderRecord | undefined;
  if (!order) return null;
  return { order, items: await getOrderItems(orderId) };
}

export async function updateOrderStatus(
  orderId: number,
  status: string
): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  await pool.query(`UPDATE ${SCHEMA}.orders SET status = $1 WHERE id = $2`, [
    status,
    orderId,
  ]);
}

export async function listOrdersForUser(userId: number): Promise<OrderRecord[]> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM ${SCHEMA}.orders WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows as OrderRecord[];
}

export async function createUser(
  email: string,
  name: string,
  passwordHash: string,
  companyName: string
): Promise<UserRecord> {
  await ensureSchema();
  const pool = getPool();
  // email_verified defaults to true: by the time this runs, the caller has
  // already proven the email via issueVerificationCode/checkVerificationCode.
  const result = await pool.query(
    `INSERT INTO ${SCHEMA}.users (email, name, password_hash, company_name)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [email.toLowerCase(), name, passwordHash, companyName]
  );
  return result.rows[0] as UserRecord;
}

export async function listUsers(): Promise<
  Pick<UserRecord, "id" | "created_at" | "email" | "name" | "company_name">[]
> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT id, created_at, email, name, company_name
     FROM ${SCHEMA}.users ORDER BY created_at DESC`
  );
  return result.rows;
}

// Every account is now created only after its email is verified (see
// issueVerificationCode/checkVerificationCode), so there's no more
// verified-vs-unverified split worth surfacing here — just the count.
export async function getAccountStats(): Promise<{ total: number }> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(`SELECT count(*)::int AS total FROM ${SCHEMA}.users`);
  return { total: result.rows[0]?.total ?? 0 };
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM ${SCHEMA}.users WHERE email = $1`,
    [email.toLowerCase()]
  );
  return (result.rows[0] as UserRecord) ?? null;
}

export async function getUserById(id: number): Promise<UserRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(`SELECT * FROM ${SCHEMA}.users WHERE id = $1`, [
    id,
  ]);
  return (result.rows[0] as UserRecord) ?? null;
}

export async function createInvoice(
  orderId: number,
  subtotal: number,
  discountPercent: number,
  discountAmount: number,
  total: number,
  sentTo: string
): Promise<InvoiceRecord> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `INSERT INTO ${SCHEMA}.invoices
       (order_id, subtotal, discount_percent, discount_amount, total, sent_to)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [orderId, subtotal, discountPercent, discountAmount, total, sentTo]
  );
  await pool.query(
    `UPDATE ${SCHEMA}.orders
       SET discount_percent = $1, discount_amount = $2, total = $3
     WHERE id = $4`,
    [discountPercent, discountAmount, total, orderId]
  );
  return result.rows[0] as InvoiceRecord;
}

export async function getInvoicesForOrders(
  orderIds: number[]
): Promise<Record<number, InvoiceRecord>> {
  await ensureSchema();
  if (orderIds.length === 0) return {};
  const pool = getPool();
  const result = await pool.query(
    `SELECT DISTINCT ON (order_id) * FROM ${SCHEMA}.invoices
     WHERE order_id = ANY($1::int[]) ORDER BY order_id, created_at DESC`,
    [orderIds]
  );
  const map: Record<number, InvoiceRecord> = {};
  for (const row of result.rows as InvoiceRecord[]) {
    map[row.order_id] = row;
  }
  return map;
}

export async function recordPageView(
  path: string,
  productSku?: string | null
): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  await pool.query(
    `INSERT INTO ${SCHEMA}.page_views (path, product_sku) VALUES ($1, $2)`,
    [path, productSku ?? null]
  );
}

export type AnalyticsSummary = {
  totalViews: number;
  uniquePaths: number;
  topPaths: { path: string; views: number }[];
  topViewedProducts: { sku: string; views: number }[];
  topOrderedProducts: { sku: string; product_name: string; quantity: number }[];
  totalOrders: number;
  totalRevenue: number;
  actualRevenue: number;
};

export async function getAnalyticsSummary(sinceDays = 30): Promise<AnalyticsSummary> {
  await ensureSchema();
  const pool = getPool();
  const since = new Date();
  since.setDate(since.getDate() - sinceDays);

  const totalsResult = await pool.query(
    `SELECT count(*)::int AS total, count(DISTINCT path)::int AS unique_paths
     FROM ${SCHEMA}.page_views WHERE created_at >= $1`,
    [since]
  );
  const topPathsResult = await pool.query(
    `SELECT path, count(*)::int AS views FROM ${SCHEMA}.page_views
     WHERE created_at >= $1 GROUP BY path ORDER BY views DESC LIMIT 10`,
    [since]
  );
  const topViewedProductsResult = await pool.query(
    `SELECT product_sku AS sku, count(*)::int AS views FROM ${SCHEMA}.page_views
     WHERE created_at >= $1 AND product_sku IS NOT NULL
     GROUP BY product_sku ORDER BY views DESC LIMIT 10`,
    [since]
  );
  const topOrderedProductsResult = await pool.query(
    `SELECT oi.sku, oi.product_name, sum(oi.quantity)::int AS quantity
     FROM ${SCHEMA}.order_items oi
     JOIN ${SCHEMA}.orders o ON o.id = oi.order_id
     WHERE o.created_at >= $1
     GROUP BY oi.sku, oi.product_name ORDER BY quantity DESC LIMIT 10`,
    [since]
  );
  const orderTotalsResult = await pool.query(
    `SELECT count(*)::int AS total_orders,
            coalesce(sum(total), 0) AS total_revenue,
            coalesce(sum(total) FILTER (WHERE status <> 'cancelled'), 0) AS actual_revenue
     FROM ${SCHEMA}.orders WHERE created_at >= $1`,
    [since]
  );

  return {
    totalViews: totalsResult.rows[0]?.total ?? 0,
    uniquePaths: totalsResult.rows[0]?.unique_paths ?? 0,
    topPaths: topPathsResult.rows,
    topViewedProducts: topViewedProductsResult.rows,
    topOrderedProducts: topOrderedProductsResult.rows,
    totalOrders: orderTotalsResult.rows[0]?.total_orders ?? 0,
    totalRevenue: Number(orderTotalsResult.rows[0]?.total_revenue ?? 0),
    actualRevenue: Number(orderTotalsResult.rows[0]?.actual_revenue ?? 0),
  };
}
