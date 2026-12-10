import assert from "node:assert/strict";
import test from "node:test";

import { absolutizeDescHtml } from "./productDescription.ts";

const KV_URL = "https://www.kidsvillage.co.kr/shop/item.php?it_id=1792112017";

test("相對路徑圖片補上來源網域", () => {
  assert.equal(
    absolutizeDescHtml('<img src="/data/item/1792112017/a.jpg" alt="x">', KV_URL),
    '<img src="https://www.kidsvillage.co.kr/data/item/1792112017/a.jpg" alt="x">'
  );
});

test("絕對網址與 protocol-relative 網址不變", () => {
  const html = '<img src="https://cdn.example.com/a.jpg"><img src=\'//cdn.example.com/b.jpg\'>';
  assert.equal(absolutizeDescHtml(html, KV_URL), html);
});

test("沒有原始網址或描述時原樣回傳", () => {
  assert.equal(absolutizeDescHtml('<img src="/a.jpg">', null), '<img src="/a.jpg">');
  assert.equal(absolutizeDescHtml(null, KV_URL), null);
  assert.equal(absolutizeDescHtml('<img src="/a.jpg">', "not a url"), '<img src="/a.jpg">');
});
