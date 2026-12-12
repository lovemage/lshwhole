import "server-only";
import { pool } from "@/lib/db";
import type { RecipientInfo } from "@/lib/shipping";

type Queryable = { query: (sql: string, params: unknown[]) => Promise<unknown> };

/**
 * 將收件資料存為會員預設值。
 * 選 7-11 時只更新門市、保留宅配地址；選宅配時只更新地址、保留常用門市，切換方式不會遺失另一組資料。
 */
export async function saveRecipientToProfile(userId: string, r: RecipientInfo, client: Queryable = pool()) {
  await client.query(
    `UPDATE profiles SET
        display_name = $2,
        phone = $3,
        shipping_method = $4,
        delivery_address = CASE WHEN $4 = 'HOME' THEN $5 ELSE delivery_address END,
        cvs_store_id = CASE WHEN $4 = 'CVS' THEN $6 ELSE cvs_store_id END,
        cvs_store_name = CASE WHEN $4 = 'CVS' THEN $7 ELSE cvs_store_name END,
        cvs_store_address = CASE WHEN $4 = 'CVS' THEN $8 ELSE cvs_store_address END,
        updated_at = now()
      WHERE user_id = $1`,
    [userId, r.name, r.phone, r.method, r.address, r.cvsStore?.id ?? null, r.cvsStore?.name ?? null, r.cvsStore?.address ?? null]
  );
}
