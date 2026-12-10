import { Pool, types } from "pg";
import { randomBytes } from "crypto";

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
        ALTER TABLE ${SCHEMA}.users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;
        ALTER TABLE ${SCHEMA}.users ADD COLUMN IF NOT EXISTS verification_token TEXT;
        ALTER TABLE ${SCHEMA}.users ADD COLUMN IF NOT EXISTS verification_token_expires TIMESTAMPTZ;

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
  verification_token: string | null;
  verification_token_expires: string | null;
};

const VERIFICATION_TOKEN_TTL_HOURS = 48;

function newVerificationToken(): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date();
  expiresAt.setHours(expiresAt.getHours() + VERIFICATION_TOKEN_TTL_HOURS);
  return { token, expiresAt };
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
  const { token, expiresAt } = newVerificationToken();
  const result = await pool.query(
    `INSERT INTO ${SCHEMA}.users
       (email, name, password_hash, company_name, verification_token, verification_token_expires)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [email.toLowerCase(), name, passwordHash, companyName, token, expiresAt.toISOString()]
  );
  return result.rows[0] as UserRecord;
}

export async function regenerateVerificationToken(
  userId: number
): Promise<{ token: string } | null> {
  await ensureSchema();
  const pool = getPool();
  const { token, expiresAt } = newVerificationToken();
  const result = await pool.query(
    `UPDATE ${SCHEMA}.users SET verification_token = $1, verification_token_expires = $2
     WHERE id = $3 RETURNING id`,
    [token, expiresAt.toISOString(), userId]
  );
  return result.rows[0] ? { token } : null;
}

export async function verifyEmailByToken(
  token: string
): Promise<"ok" | "expired" | "invalid"> {
  await ensureSchema();
  const pool = getPool();
  const existing = await pool.query(
    `SELECT id, verification_token_expires FROM ${SCHEMA}.users WHERE verification_token = $1`,
    [token]
  );
  const row = existing.rows[0] as { id: number; verification_token_expires: string } | undefined;
  if (!row) return "invalid";
  if (new Date(row.verification_token_expires).getTime() < Date.now()) return "expired";

  await pool.query(
    `UPDATE ${SCHEMA}.users
     SET email_verified = true, verification_token = NULL, verification_token_expires = NULL
     WHERE id = $1`,
    [row.id]
  );
  return "ok";
}

export async function listUsers(): Promise<
  Pick<UserRecord, "id" | "created_at" | "email" | "name" | "company_name" | "email_verified">[]
> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT id, created_at, email, name, company_name, email_verified
     FROM ${SCHEMA}.users ORDER BY created_at DESC`
  );
  return result.rows;
}

export async function getAccountStats(): Promise<{ total: number; verified: number }> {
  await ensureSchema();
  const pool = getPool();
  const result = await pool.query(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE email_verified)::int AS verified
     FROM ${SCHEMA}.users`
  );
  return {
    total: result.rows[0]?.total ?? 0,
    verified: result.rows[0]?.verified ?? 0,
  };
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
