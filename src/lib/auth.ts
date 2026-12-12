import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { hashPassword, verifyPassword } from "../../scripts/password.mjs";

/** Email + 密碼認證。Session token 只存在 httpOnly cookie，資料庫僅保存其 SHA-256。 */

const SESSION_COOKIE = "lsh_session";
const SESSION_DAYS = 30;
const RESET_TOKEN_MINUTES = 60;
const MAX_LOGIN_FAILURES = 10;
const LOGIN_FAILURE_WINDOW_MINUTES = 15;

// Email 驗證碼
const CODE_MINUTES = 10;
const CODE_MAX_ATTEMPTS = 5;
const CODE_RESEND_SECONDS = 60;
const CODE_MAX_SENDS = 5;
const REGISTER_CODES_PER_HOUR = 5;
const CHALLENGE_COOKIE = "lsh_login_challenge";
// 通過登入驗證碼的瀏覽器，期間內再登入免驗證碼
const DEVICE_COOKIE = "lsh_device";
const DEVICE_DAYS = 90;

export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;

export interface AuthUser {
  id: string;
  email: string;
  isAdmin: boolean;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const newCode = () => randomInt(0, 1_000_000).toString().padStart(6, "0");
const codeHash = (salt: string, code: string) => sha256(`${salt}:${code}`);
const normalizeCode = (value: unknown) => (typeof value === "string" ? value.replace(/\s/g, "") : "");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieBase = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };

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

/** 密碼正確後：管理員與信任裝置直接登入；其餘新裝置／瀏覽器寄出登入驗證碼（requireCode）。 */
export async function login(
  email: string,
  password: string,
  remember: boolean
): Promise<{ ok: true; requireCode: boolean } | AuthFailure> {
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
  // 管理員帳號的 Email 不一定是可收信信箱，僅以密碼登入、不寄登入驗證碼
  if (user.is_admin || (await isTrustedDevice(user.id))) {
    await startSession(user.id, remember);
    return { ok: true, requireCode: false };
  }
  const sent = await startLoginChallenge(user.id, email, remember);
  return sent.ok ? { ok: true, requireCode: true } : sent;
}

// ---------------------------------------------------------------- Email 驗證碼

const EMAIL_FAILED: AuthFailure = { ok: false, status: 502, error: "驗證碼寄送失敗，請稍後重試" };
const CODE_INVALID: AuthFailure = { ok: false, status: 400, error: "驗證碼錯誤或已過期" };

async function mailCode(email: string, template: "register_code" | "login_code", code: string) {
  const result = await sendEmail(email, template, { code, minutes: CODE_MINUTES });
  return result.success;
}

/**
 * 嘗試一次驗證碼：先原子地累加 attempts（超過上限即失效），比對成功才刪除該筆。
 * code_hash 以 email 為 salt。
 */
async function consumeCode(
  where: string,
  params: unknown[],
  code: string
): Promise<{ user_id: string | null; remember: boolean } | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const { rows } = await pool().query(
    `UPDATE auth_codes SET attempts = attempts + 1
      WHERE id = (SELECT id FROM auth_codes WHERE ${where} AND expires_at > now() ORDER BY created_at DESC LIMIT 1)
        AND attempts < ${CODE_MAX_ATTEMPTS}
      RETURNING id, email, code_hash, user_id, remember`,
    params
  );
  const row = rows[0];
  if (!row || !sameHash(row.code_hash, codeHash(row.email, code))) return null;
  await pool().query("DELETE FROM auth_codes WHERE id = $1", [row.id]);
  return { user_id: row.user_id, remember: row.remember };
}

/** 註冊第一步：寄送 Email 驗證碼。 */
export async function sendRegisterCode(email: string): Promise<{ ok: true } | AuthFailure> {
  const exists = await pool().query("SELECT 1 FROM users WHERE lower(email) = $1", [email]);
  if (exists.rowCount) return { ok: false, status: 409, error: "此 Email 已註冊" };

  const { rows } = await pool().query(
    `SELECT count(*)::int AS hour,
            count(*) FILTER (WHERE created_at > now() - make_interval(secs => $2))::int AS recent
       FROM auth_codes WHERE purpose = 'register' AND email = $1 AND created_at > now() - interval '1 hour'`,
    [email, CODE_RESEND_SECONDS]
  );
  if (rows[0].recent > 0) return { ok: false, status: 429, error: `請於 ${CODE_RESEND_SECONDS} 秒後再重新發送` };
  if (rows[0].hour >= REGISTER_CODES_PER_HOUR) return { ok: false, status: 429, error: "發送次數過多，請 1 小時後再試" };

  const code = newCode();
  await pool().query("DELETE FROM auth_codes WHERE expires_at < now() - interval '1 day'");
  // 舊碼立即失效（設為過期，保留筆數供每小時上限計算）
  await pool().query(
    "UPDATE auth_codes SET expires_at = now() WHERE purpose = 'register' AND email = $1 AND expires_at > now()",
    [email]
  );
  const { rows: inserted } = await pool().query(
    `INSERT INTO auth_codes (purpose, email, code_hash, expires_at)
     VALUES ('register', $1, $2, now() + make_interval(mins => $3)) RETURNING id`,
    [email, codeHash(email, code), CODE_MINUTES]
  );
  if (!(await mailCode(email, "register_code", code))) {
    await pool().query("DELETE FROM auth_codes WHERE id = $1", [inserted[0].id]);
    return EMAIL_FAILED;
  }
  return { ok: true };
}

/** 註冊第二步：驗證碼正確才可建立帳號。 */
export async function verifyRegisterCode(email: string, code: unknown): Promise<boolean> {
  const result = await consumeCode("purpose = 'register' AND email = $1", [email], normalizeCode(code));
  return result !== null;
}

/** 新裝置登入：建立 challenge（httpOnly cookie）並寄出驗證碼。 */
async function startLoginChallenge(userId: string, email: string, remember: boolean): Promise<{ ok: true } | AuthFailure> {
  const challenge = newToken();
  const store = await cookies();
  const setChallengeCookie = () =>
    store.set(CHALLENGE_COOKIE, challenge, { ...cookieBase, maxAge: CODE_MINUTES * 60 });

  // 剛寄過的驗證碼仍有效時（例如重新整理頁面後再登入），沿用該碼、不重寄
  const recent = await pool().query(
    `SELECT id, email FROM auth_codes WHERE purpose = 'login' AND user_id = $1 AND expires_at > now()
        AND attempts < ${CODE_MAX_ATTEMPTS} AND created_at > now() - make_interval(secs => $2)
      ORDER BY created_at DESC LIMIT 1`,
    [userId, CODE_RESEND_SECONDS]
  );
  if (recent.rows[0]) {
    await pool().query("UPDATE auth_codes SET challenge_hash = $2, remember = $3 WHERE id = $1", [
      recent.rows[0].id,
      sha256(challenge),
      remember,
    ]);
    setChallengeCookie();
    return { ok: true };
  }

  const code = newCode();
  await pool().query("DELETE FROM auth_codes WHERE (purpose = 'login' AND user_id = $1) OR expires_at < now() - interval '1 day'", [
    userId,
  ]);
  const { rows } = await pool().query(
    `INSERT INTO auth_codes (purpose, email, user_id, challenge_hash, code_hash, remember, expires_at)
     VALUES ('login', $1, $2, $3, $4, $5, now() + make_interval(mins => $6)) RETURNING id`,
    [email, userId, sha256(challenge), codeHash(email, code), remember, CODE_MINUTES]
  );
  if (!(await mailCode(email, "login_code", code))) {
    await pool().query("DELETE FROM auth_codes WHERE id = $1", [rows[0].id]);
    return EMAIL_FAILED;
  }
  setChallengeCookie();
  return { ok: true };
}

/** 登入第二步：驗證碼正確 → 建立 session 並信任此瀏覽器。 */
export async function verifyLoginCode(code: unknown): Promise<{ ok: true } | AuthFailure> {
  const store = await cookies();
  const challenge = store.get(CHALLENGE_COOKIE)?.value;
  if (!challenge) return { ok: false, status: 400, error: "驗證已逾時，請重新登入" };

  const result = await consumeCode(
    "purpose = 'login' AND challenge_hash = $1",
    [sha256(challenge)],
    normalizeCode(code)
  );
  if (!result?.user_id) return CODE_INVALID;
  store.delete(CHALLENGE_COOKIE);

  // 驗證期間帳號可能被鎖定或停用
  const { rows } = await pool().query(
    "SELECT 1 FROM profiles WHERE user_id = $1 AND (is_admin OR (login_enabled AND account_status <> 'LOCKED'))",
    [result.user_id]
  );
  if (!rows[0]) return { ok: false, status: 403, error: "帳號目前無法登入，請聯繫管理員" };

  await startSession(result.user_id, result.remember);
  await trustDevice(result.user_id);
  return { ok: true };
}

/** 重寄登入驗證碼（同一 challenge）。 */
export async function resendLoginCode(): Promise<{ ok: true } | AuthFailure> {
  const challenge = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!challenge) return { ok: false, status: 400, error: "驗證已逾時，請重新登入" };

  const { rows } = await pool().query(
    `SELECT id, email, sends, created_at > now() - make_interval(secs => $2) AS too_soon
       FROM auth_codes WHERE purpose = 'login' AND challenge_hash = $1`,
    [sha256(challenge), CODE_RESEND_SECONDS]
  );
  const row = rows[0];
  if (!row) return { ok: false, status: 400, error: "驗證已逾時，請重新登入" };
  if (row.too_soon) return { ok: false, status: 429, error: `請於 ${CODE_RESEND_SECONDS} 秒後再重新發送` };
  if (row.sends >= CODE_MAX_SENDS) return { ok: false, status: 429, error: "發送次數過多，請重新登入" };

  const code = newCode();
  await pool().query(
    `UPDATE auth_codes SET code_hash = $2, attempts = 0, sends = sends + 1, created_at = now(),
            expires_at = now() + make_interval(mins => $3)
      WHERE id = $1`,
    [row.id, codeHash(row.email, code), CODE_MINUTES]
  );
  if (!(await mailCode(row.email, "login_code", code))) return EMAIL_FAILED;
  (await cookies()).set(CHALLENGE_COOKIE, challenge, { ...cookieBase, maxAge: CODE_MINUTES * 60 });
  return { ok: true };
}

// ---------------------------------------------------------------- 信任裝置

async function isTrustedDevice(userId: string): Promise<boolean> {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!token) return false;
  const { rowCount } = await pool().query(
    "SELECT 1 FROM trusted_devices WHERE token_hash = $1 AND user_id = $2 AND expires_at > now()",
    [sha256(token), userId]
  );
  return Boolean(rowCount);
}

async function trustDevice(userId: string) {
  const token = newToken();
  await pool().query("DELETE FROM trusted_devices WHERE expires_at < now()");
  await pool().query(
    "INSERT INTO trusted_devices (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [sha256(token), userId, DEVICE_DAYS]
  );
  (await cookies()).set(DEVICE_COOKIE, token, { ...cookieBase, maxAge: DEVICE_DAYS * 86400 });
}

export interface NewUser {
  email: string;
  password: string;
  displayName?: string;
  phone?: string;
  deliveryAddress?: string;
  shippingMethod?: "CVS" | "HOME";
  cvsStore?: { id: string; name: string; address: string } | null;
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
      `INSERT INTO profiles (user_id, email, display_name, phone, delivery_address, is_admin, terms_accepted_at,
                             shipping_method, cvs_store_id, cvs_store_name, cvs_store_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        userId,
        input.email,
        input.displayName || "",
        input.phone || "",
        input.deliveryAddress || "",
        isAdmin,
        input.termsAccepted ? new Date() : null,
        input.shippingMethod ?? null,
        input.cvsStore?.id ?? null,
        input.cvsStore?.name ?? null,
        input.cvsStore?.address ?? null,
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
  // 新密碼生效後，所有裝置都需重新通過登入驗證碼
  await pool().query("DELETE FROM trusted_devices WHERE user_id = $1", [userId]);
  await pool().query("DELETE FROM auth_codes WHERE purpose = 'login' AND user_id = $1", [userId]);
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
