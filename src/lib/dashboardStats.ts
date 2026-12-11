interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export interface Comparison {
  current: number;
  previous: number;
}

export interface DashboardData {
  /** 本月 1 日至今，與上月同期（上月 1 日至上月同日同時）比較 */
  month: { sales: Comparison; orders: Comparison; members: Comparison };
  /** 最近 30 天（含今天），與再往前 30 天比較 */
  last30Days: Comparison & { daily: Array<{ date: string; sales: number }> };
  /** 最近 30 天各 L1 分類的銷售額，由高到低 */
  categories: Array<{ name: string; sales: number }>;
}

// 以台灣時間切月份與日期
const LOCAL_NOW = "($1::timestamptz AT TIME ZONE 'Asia/Taipei')";

// 有效訂單：排除已取消與全數退款；淨額扣除部分缺貨退款，不含運費
const VALID_ORDERS = `
  SELECT o.id, o.created_at AT TIME ZONE 'Asia/Taipei' AS at,
         o.total_twd - COALESCE((SELECT sum(i.refund_amount) FROM order_items i WHERE i.order_id = o.id), 0) AS net
    FROM orders o
   WHERE o.status NOT IN ('CANCELLED', 'REFUNDED')`;

const MONTH_PERIODS = `
  SELECT date_trunc('month', ${LOCAL_NOW}) AS cur_start,
         ${LOCAL_NOW} AS cur_end,
         date_trunc('month', ${LOCAL_NOW}) - interval '1 month' AS prev_start,
         ${LOCAL_NOW} - interval '1 month' AS prev_end`;

export async function getDashboardData(db: Queryable, now: Date = new Date()): Promise<DashboardData> {
  const params = [now.toISOString()];
  const [orders, members, daily, previous, categories] = await Promise.all([
    db.query(
      `WITH o AS (${VALID_ORDERS}), p AS (${MONTH_PERIODS})
       SELECT COALESCE(sum(net) FILTER (WHERE at >= cur_start AND at <= cur_end), 0)::float8 AS sales,
              COALESCE(sum(net) FILTER (WHERE at >= prev_start AND at <= prev_end), 0)::float8 AS prev_sales,
              (count(*) FILTER (WHERE at >= cur_start AND at <= cur_end))::int AS orders,
              (count(*) FILTER (WHERE at >= prev_start AND at <= prev_end))::int AS prev_orders
         FROM o, p`,
      params
    ),
    db.query(
      `WITH m AS (SELECT created_at AT TIME ZONE 'Asia/Taipei' AS at FROM profiles WHERE NOT is_admin), p AS (${MONTH_PERIODS})
       SELECT (count(*) FILTER (WHERE at >= cur_start AND at <= cur_end))::int AS members,
              (count(*) FILTER (WHERE at >= prev_start AND at <= prev_end))::int AS prev_members
         FROM m, p`,
      params
    ),
    db.query(
      `WITH o AS (${VALID_ORDERS})
       SELECT to_char(d, 'YYYY-MM-DD') AS date, COALESCE(sum(o.net), 0)::float8 AS sales
         FROM generate_series(${LOCAL_NOW}::date - interval '29 days', ${LOCAL_NOW}::date, interval '1 day') d
         LEFT JOIN o ON o.at >= d AND o.at < d + interval '1 day' AND o.at <= ${LOCAL_NOW}
        GROUP BY d ORDER BY d`,
      params
    ),
    db.query(
      `WITH o AS (${VALID_ORDERS})
       SELECT COALESCE(sum(net), 0)::float8 AS sales FROM o
        WHERE at >= ${LOCAL_NOW}::date - interval '59 days' AND at <= ${LOCAL_NOW} - interval '30 days'`,
      params
    ),
    // 商品屬於多個 L1 時平均分攤，避免重複計算
    db.query(
      `WITH o AS (${VALID_ORDERS}),
       lines AS (
         SELECT i.product_id, i.unit_price_twd * i.qty - COALESCE(i.refund_amount, 0) AS net
           FROM order_items i JOIN o ON o.id = i.order_id
          WHERE o.at >= ${LOCAL_NOW}::date - interval '29 days' AND o.at <= ${LOCAL_NOW}
       ),
       l1 AS (
         SELECT m.product_id, c.name, count(*) OVER (PARTITION BY m.product_id) AS parts
           FROM product_category_map m JOIN categories c ON c.id = m.category_id AND c.level = 1
       )
       SELECT COALESCE(l1.name, '未分類') AS name, round(sum(lines.net::numeric / COALESCE(l1.parts, 1)))::float8 AS sales
         FROM lines LEFT JOIN l1 ON l1.product_id = lines.product_id
        GROUP BY 1 HAVING sum(lines.net) > 0 ORDER BY 2 DESC, 1`,
      params
    ),
  ]);

  const o = orders.rows[0];
  const m = members.rows[0];
  return {
    month: {
      sales: { current: o.sales, previous: o.prev_sales },
      orders: { current: o.orders, previous: o.prev_orders },
      members: { current: m.members, previous: m.prev_members },
    },
    last30Days: {
      current: daily.rows.reduce((sum, d) => sum + d.sales, 0),
      previous: previous.rows[0].sales,
      daily: daily.rows as Array<{ date: string; sales: number }>,
    },
    categories: categories.rows as Array<{ name: string; sales: number }>,
  };
}
