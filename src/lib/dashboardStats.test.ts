import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

import { getDashboardData } from "./dashboardStats.ts";

const NOW = new Date("2026-12-11T08:00:00Z"); // 台灣 12/11 16:00
const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

async function setup() {
  const db = new PGlite();
  await db.exec(readFileSync(new URL("../../db/migrations/001_init.sql", import.meta.url), "utf8"));
  return db;
}

test("沒有資料時全部為 0，仍回傳 30 天", async () => {
  const data = await getDashboardData(await setup(), NOW);
  assert.deepEqual(data.month, {
    sales: { current: 0, previous: 0 },
    orders: { current: 0, previous: 0 },
    members: { current: 0, previous: 0 },
  });
  assert.equal(data.last30Days.daily.length, 30);
  assert.equal(data.last30Days.daily[0].date, "2026-11-12");
  assert.equal(data.last30Days.daily[29].date, "2026-12-11");
  assert.deepEqual(data.categories, []);
});

test("排除取消與退款、依台灣時間分日，並與上月同期比較", async () => {
  const db = await setup();
  await db.exec(`
    INSERT INTO users (id, email, password_hash) SELECT ('00000000-0000-0000-0000-00000000000' || n)::uuid, n || '@x.test', 'x' FROM generate_series(1, 4) n;
    INSERT INTO profiles (user_id, is_admin, created_at) VALUES
      ('${uid(1)}', false, '2026-12-05T00:00Z'), ('${uid(2)}', true, '2026-12-05T00:00Z'),
      ('${uid(3)}', false, '2026-11-05T00:00Z'), ('${uid(4)}', false, '2026-11-20T00:00Z');
    INSERT INTO categories (id, slug, name, level) VALUES (1, 'KR', '韓國', 1), (2, 'JP', '日本', 1), (3, 'TOY', '玩具', 2);
    INSERT INTO products (id, sku) VALUES (1, 'a'), (2, 'b'), (3, 'c');
    INSERT INTO product_category_map VALUES (1, 1), (1, 3), (2, 1), (2, 2);
    INSERT INTO orders (id, user_id, status, total_twd, created_at) VALUES
      (1, '${uid(1)}', 'PENDING',   1000, '2026-11-30T16:30Z'),
      (2, '${uid(1)}', 'COMPLETED',  600, '2026-12-10T15:59Z'),
      (3, '${uid(1)}', 'CANCELLED', 9999, '2026-12-10T10:00Z'),
      (4, '${uid(1)}', 'REFUNDED',  8888, '2026-12-10T10:00Z'),
      (5, '${uid(1)}', 'COMPLETED',  500, '2026-11-05T10:00Z'),
      (6, '${uid(1)}', 'COMPLETED',  300, '2026-11-25T10:00Z');
    INSERT INTO order_items (order_id, product_id, qty, unit_price_twd, refund_amount) VALUES
      (1, 1, 2, 500, 200), (2, 2, 1, 400, 0), (2, 3, 1, 200, 0),
      (3, 1, 1, 9999, 9999), (4, 1, 1, 8888, 8888), (5, 1, 1, 500, 0), (6, 1, 1, 300, 0);
  `);
  const data = await getDashboardData(db, NOW);

  // 訂單 1 是 UTC 11/30、台灣 12/1，算在 12 月；扣除 200 退款
  assert.deepEqual(data.month.sales, { current: 1400, previous: 500 });
  // 11/25 的訂單晚於上月同期，不列入比較
  assert.deepEqual(data.month.orders, { current: 2, previous: 1 });
  assert.deepEqual(data.month.members, { current: 1, previous: 1 });

  assert.equal(data.last30Days.current, 1700);
  assert.equal(data.last30Days.previous, 500);
  assert.deepEqual(
    data.last30Days.daily.filter((d) => d.sales),
    [{ date: "2026-11-25", sales: 300 }, { date: "2026-12-01", sales: 800 }, { date: "2026-12-10", sales: 600 }]
  );
  // 商品 2 同時屬於韓國與日本，各分一半；分類加總等於期間銷售額
  assert.deepEqual(data.categories, [
    { name: "韓國", sales: 1300 },
    { name: "日本", sales: 200 },
    { name: "未分類", sales: 200 },
  ]);
});
