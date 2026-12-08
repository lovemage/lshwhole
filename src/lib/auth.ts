import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { hashPassword, verifyPassword } from "../../scripts/password.mjs";

/** Email + 密碼認證。Session token 只存在 httpOnly cookie，資料庫僅保存其 SHA-256。 */

const SESSION_COOKIE = "lsh_session";
const SESSION_DAYS = 30;
const RESET_TOKEN_MINUTES = 60;
const MAX_LOGIN_FAILURES = 10;
const LOGIN_FAILURE_WINDOW_MINUTES = 15;

export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;

export interface AuthUser {
  id: string;
  email: string;
  isAdmin: boolean;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

export const normalizeEmail = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
export const isValidEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export const isValidPassword = (value: unknown): value is string =>
  typeof value === "string" && value.length >= MIN_PASSWORD_LENGTH && value.length <= MAX_PASSWORD_LENGTH;

// ---------------------------------------------------------------- Session

/** 目前登入者；被鎖定或停用登入的會員視同未登入（管理員不受限）。 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const { rows } = await pool().query(
    `SELECT u.id, u.email, p.is_admin
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN profiles p ON p.user_id = u.id
      WHERE s.token_hash = $1 AND s.expires_at > now()
        AND (p.is_admin OR (p.login_enabled AND p.account_status <> 'LOCKED'))`,
    [sha256(token)]
  );
  return rows[0] ? { id: rows[0].id, email: rows[0].email, isAdmin: rows[0].is_admin } : null;
}

async function startSession(userId: string, remember: boolean) {
  const token = newToken();
  await pool().query("DELETE FROM sessions WHERE expires_at < now()");
  await pool().query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [sha256(token), userId, SESSION_DAYS]
  );
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // 未勾選「記住我」時為瀏覽器 session cookie
    ...(remember ? { maxAge: SESSION_DAYS * 86400 } : {}),
  });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await pool().query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  store.delete(SESSION_COOKIE);
}

/** API 守門：非管理員時回傳錯誤 Response，管理員則回傳 null。 */
export async function denyNonAdmin(): Promise<NextResponse | null> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "未登入" }, { status: 401 });
  if (!user.isAdmin) return NextResponse.json({ error: "無權限執行此操作" }, { status: 403 });
  return null;
}

// ---------------------------------------------------------------- 登入與註冊

type AuthFailure = { ok: false; status: number; error: string };

// 帳號不存在時也做一次等價運算，避免以回應時間判斷 Email 是否註冊
let dummyHash: Promise<string> | undefined;

export async function login(email: string, password: string, remember: boolean): Promise<{ ok: true } | AuthFailure> {
  const failures = await pool().query(
    "SELECT count(*) AS count FROM login_failures WHERE email = $1 AND created_at > now() - make_interval(mins => $2)",
    [email, LOGIN_FAILURE_WINDOW_MINUTES]
  );
  if (failures.rows[0].count >= MAX_LOGIN_FAILURES) {
    return { ok: false, status: 429, error: "登入失敗次數過多，請 15 分鐘後再試" };
  }

  const { rows } = await pool().query(
    `SELECT u.id, u.password_hash, p.is_admin, p.login_enabled, p.account_status
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE lower(u.email) = $1`,
    [email]
  );
  const user = rows[0];
  dummyHash ??= hashPassword(newToken());
  const matches = await verifyPassword(password, user?.password_hash ?? (await dummyHash));
  if (!user || !matches) {
    await pool().query("INSERT INTO login_failures (email) VALUES ($1)", [email]);
    return { ok: false, status: 401, error: "Email 或密碼錯誤" };
  }

  if (!user.is_admin) {
    if (user.account_status === "LOCKED") return { ok: false, status: 403, error: "帳號已被鎖定，請聯繫管理員" };
    if (!user.login_enabled) return { ok: false, status: 403, error: "系統無偵測到每月訂單，請聯繫管理員" };
  }

  await pool().query("DELETE FROM login_failures WHERE email = $1 OR created_at < now() - interval '1 day'", [email]);
  await startSession(user.id, remember);
  return { ok: true };
}

export interface NewUser {
  email: string;
  password: string;
  displayName?: string;
  phone?: string;
  deliveryAddress?: string;
  /** 有值時建立為管理子帳號 */
  adminPermissions?: string[];
  termsAccepted?: boolean;
}

export async function createUser(input: NewUser): Promise<{ ok: true; userId: string } | AuthFailure> {
  const passwordHash = await hashPassword(input.password);
  const isAdmin = input.adminPermissions !== undefined;
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", [
      input.email,
      passwordHash,
    ]);
    const userId: string = rows[0].id;
    await client.query(
      `INSERT INTO profiles (user_id, email, display_name, phone, delivery_address, is_admin, terms_accepted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        userId,
        input.email,
        input.displayName || "",
        input.phone || "",
        input.deliveryAddress || "",
        isAdmin,
        input.termsAccepted ? new Date() : null,
      ]
    );
    if (isAdmin) {
      await client.query("INSERT INTO admin_sub_accounts (user_id, permissions) VALUES ($1, $2)", [
        userId,
        JSON.stringify(input.adminPermissions),
      ]);
    }
    await client.query("COMMIT");
    return { ok: true, userId };
  } catch (err) {
    await client.query("ROLLBACK");
    if ((err as { code?: string }).code === "23505") {
      return { ok: false, status: 409, error: "此 Email 已註冊" };
    }
    throw err;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------- 密碼

/** 變更密碼並登出該帳號所有裝置。 */
export async function setPassword(userId: string, password: string) {
  const hash = await hashPassword(password);
  await pool().query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [userId, hash]);
  await pool().query("DELETE FROM sessions WHERE user_id = $1", [userId]);
  await pool().query("DELETE FROM password_reset_tokens WHERE user_id = $1", [userId]);
}

/** 建立一次性重設 token；Email 不存在或 1 分鐘內已申請過則回傳 null。 */
export async function createPasswordResetToken(email: string): Promise<string | null> {
  const token = newToken();
  const { rowCount } = await pool().query(
    `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
     SELECT $1, u.id, now() + make_interval(mins => $3) FROM users u
      WHERE lower(u.email) = $2
        AND NOT EXISTS (SELECT 1 FROM password_reset_tokens t
                         WHERE t.user_id = u.id AND t.created_at > now() - interval '1 minute')`,
    [sha256(token), email, RESET_TOKEN_MINUTES]
  );
  return rowCount ? token : null;
}

export async function resetPassword(token: string, password: string): Promise<boolean> {
  const { rows } = await pool().query(
    "DELETE FROM password_reset_tokens WHERE token_hash = $1 AND expires_at > now() RETURNING user_id",
    [sha256(token)]
  );
  if (!rows[0]) return false;
  await setPassword(rows[0].user_id, password);
  return true;
}
