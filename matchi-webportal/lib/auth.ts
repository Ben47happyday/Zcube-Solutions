import crypto from "crypto";

const COOKIE_NAME = "heymat_admin";
const USER_COOKIE_NAME = "heymat_user";

function getAdminSecret(): string {
  return process.env.ADMIN_PASSWORD || "changeme";
}

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || getAdminSecret();
}

function sign(value: string, secret: string): string {
  const h = crypto.createHmac("sha256", secret).update(value).digest("hex");
  return `${value}.${h}`;
}

function verify(token: string | undefined | null, secret: string): string | null {
  if (!token) return null;
  const idx = token.lastIndexOf(".");
  if (idx === -1) return null;
  const value = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = crypto.createHmac("sha256", secret).update(value).digest("hex");
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  return value;
}

export function makeSessionToken(): string {
  const payload = `admin:${Date.now()}`;
  return sign(payload, getAdminSecret());
}

export function verifySessionToken(token: string | undefined | null): boolean {
  return verify(token, getAdminSecret()) !== null;
}

export function checkAdminCredentials(username: string, password: string): boolean {
  const expectedUsername = process.env.ADMIN_USERNAME || "admin";
  if (username !== expectedUsername) return false;
  const storedHash = process.env.ADMIN_PASSWORD_HASH;
  if (storedHash) return verifyPassword(password, storedHash);
  // Fallback for local/dev use when only a plaintext password is configured.
  return password === getAdminSecret();
}

export const ADMIN_COOKIE_NAME = COOKIE_NAME;

// --- Customer accounts ---

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(hash, "hex"));
  } catch {
    return false;
  }
}

// Proof that an email address just passed the registration verification-code
// step, so the account-creation endpoint can require it without re-checking
// the code itself (the code is single-use and already deleted by then).
const EMAIL_VERIFIED_TOKEN_TTL_MS = 15 * 60 * 1000;

export function makeEmailVerifiedToken(email: string): string {
  const payload = `emailverified:${email.toLowerCase()}:${Date.now()}`;
  return sign(payload, getSessionSecret());
}

export function verifyEmailVerifiedToken(
  token: string | undefined | null,
  email: string
): boolean {
  const value = verify(token, getSessionSecret());
  if (!value) return false;
  const parts = value.split(":");
  if (parts[0] !== "emailverified") return false;
  const [, tokenEmail, timestampRaw] = parts;
  if (tokenEmail !== email.toLowerCase()) return false;
  const timestamp = Number(timestampRaw);
  if (!Number.isFinite(timestamp)) return false;
  return Date.now() - timestamp <= EMAIL_VERIFIED_TOKEN_TTL_MS;
}

export function makeUserSessionToken(userId: number): string {
  const payload = `user:${userId}:${Date.now()}`;
  return sign(payload, getSessionSecret());
}

export function verifyUserSessionToken(token: string | undefined | null): number | null {
  const value = verify(token, getSessionSecret());
  if (!value) return null;
  const parts = value.split(":");
  if (parts[0] !== "user") return null;
  const userId = Number(parts[1]);
  return Number.isFinite(userId) ? userId : null;
}

export { USER_COOKIE_NAME };
