import { fetchToyboxDescriptionImagesBatch, type ToyboxImagesResult } from "./toyboxImages.ts";

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export interface ToyboxBackfillResult {
  /** 這一批之前（不含）尚待處理的商品數，含本批 */
  pending: number;
  processed: number;
  updated: number;
  noImage: string[];
  failed: Array<{ sku: string; reason: string }>;
  /** null 代表已處理完 */
  nextAfterId: number | null;
}

// 沒有描述圖，且描述文字內也沒有 Toybox 長圖
const MISSING = `
  p.original_url ~* '^https?://(www\\.)?toybox\\.kr/'
  AND NOT EXISTS (SELECT 1 FROM product_images d WHERE d.product_id = p.id AND d.is_description)
  AND concat(p.desc_zh, p.desc_original) NOT ILIKE '%godohosting.com%'`;

/** 為已上架的 Toybox 商品補上長圖。只新增描述圖，不改動商品其他資料；可重複執行。 */
export async function backfillToyboxLongImages(
  db: Queryable,
  { afterId = 0, limit = 20 }: { afterId?: number; limit?: number } = {},
  fetchImages: (urls: string[]) => Promise<ToyboxImagesResult[]> = fetchToyboxDescriptionImagesBatch
): Promise<ToyboxBackfillResult> {
  const { rows: countRows } = await db.query(
    `SELECT count(*)::int AS pending FROM products p WHERE p.id > $1 AND ${MISSING}`,
    [afterId]
  );
  const { rows: products } = await db.query(
    `SELECT p.id, p.sku, p.original_url FROM products p WHERE p.id > $1 AND ${MISSING} ORDER BY p.id LIMIT $2`,
    [afterId, limit]
  );

  const details = await fetchImages(products.map((p) => p.original_url));
  const result: ToyboxBackfillResult = {
    pending: countRows[0].pending,
    processed: products.length,
    updated: 0,
    noImage: [],
    failed: [],
    nextAfterId: products.length === limit ? Number(products[products.length - 1].id) : null,
  };

  for (const [index, product] of products.entries()) {
    const { images, error } = details[index];
    if (error) {
      result.failed.push({ sku: product.sku, reason: error });
      continue;
    }
    if (images.length === 0) {
      result.noImage.push(product.sku);
      continue;
    }
    // 寫入時再檢查一次條件，避免同時執行時重複新增
    const { rows: inserted } = await db.query(
      `INSERT INTO product_images (product_id, url, sort, is_product, is_description)
       SELECT p.id, u.url,
              COALESCE((SELECT max(sort) FROM product_images s WHERE s.product_id = p.id), -1) + u.ord::int,
              FALSE, TRUE
         FROM products p, unnest($2::text[]) WITH ORDINALITY AS u(url, ord)
        WHERE p.id = $1 AND ${MISSING}
       RETURNING id`,
      [product.id, images]
    );
    if (inserted.length > 0) result.updated += 1;
  }
  return result;
}
