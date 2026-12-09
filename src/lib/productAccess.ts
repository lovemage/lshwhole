import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { pool } from "@/lib/db";

/**
 * 目前會員可瀏覽的商品 id；null 代表不受限制。
 * L2／L3 由各國共用，因此只看商品「直接」掛上的 L1（國家）。
 */
export async function getVisibleProductIds(): Promise<number[] | null> {
  const user = await getCurrentUser();
  if (!user || user.isAdmin) return null;
  const { rows: profiles } = await pool().query("SELECT allowed_l1_category_ids AS allowed FROM profiles WHERE user_id = $1", [user.id]);
  const allowed: number[] | null = profiles[0]?.allowed ?? null;
  if (!allowed?.length) return null;
  const { rows } = await pool().query(
    `SELECT DISTINCT m.product_id FROM product_category_map m
       JOIN categories c ON c.id = m.category_id AND c.level = 1
      WHERE m.category_id = ANY($1::bigint[])`,
    [allowed]
  );
  return rows.map((r) => r.product_id);
}
