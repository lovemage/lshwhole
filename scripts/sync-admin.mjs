// 依 ADMIN_EMAIL / ADMIN_PASSWORD 建立或更新管理員。環境變數為準：改變數後重新部署即生效。
import pg from "pg";
import { hashPassword, verifyPassword } from "./password.mjs";

const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || "";

if (!email || !password) {
  console.warn("[admin] 未設定 ADMIN_EMAIL 或 ADMIN_PASSWORD，略過管理員同步");
  process.exit(0);
}
if (password.length < 8) {
  console.error("[admin] ADMIN_PASSWORD 至少 8 碼，略過管理員同步");
  process.exit(0);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query("BEGIN");
  const { rows } = await client.query("SELECT id, password_hash FROM users WHERE lower(email) = $1 FOR UPDATE", [email]);
  let userId = rows[0]?.id;
  if (!userId) {
    const inserted = await client.query("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", [
      email,
      await hashPassword(password),
    ]);
    userId = inserted.rows[0].id;
    console.log("[admin] 已建立管理員");
  } else if (!(await verifyPassword(password, rows[0].password_hash))) {
    await client.query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [
      userId,
      await hashPassword(password),
    ]);
    await client.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    console.log("[admin] 已更新管理員密碼");
  }
  await client.query(
    `INSERT INTO profiles (user_id, email, display_name, is_admin) VALUES ($1, $2, '管理員', TRUE)
     ON CONFLICT (user_id) DO UPDATE SET is_admin = TRUE`,
    [userId, email]
  );
  await client.query("COMMIT");
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("[admin] 同步失敗:", err);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
