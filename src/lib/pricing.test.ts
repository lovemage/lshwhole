import assert from "node:assert/strict";
import test from "node:test";
import { resolveUnitPrice } from "./pricing";

const product = { wholesalePrice: 100, retailPrice: 150 };

test("零售會員不會拿到批發價", () => {
  assert.equal(resolveUnitPrice({ ...product, isWholesale: false }), 150);
  assert.equal(resolveUnitPrice({ ...product, isWholesale: false, variantPrice: 180 }), 180);
  assert.equal(resolveUnitPrice({ ...product, isWholesale: false, variantPrice: 0 }), 150);
  assert.equal(resolveUnitPrice({ isWholesale: false, wholesalePrice: 100 }), 0);
});

test("批發會員一律用批發價，未設定時用零售價", () => {
  assert.equal(resolveUnitPrice({ ...product, isWholesale: true, variantPrice: 180 }), 100);
  assert.equal(resolveUnitPrice({ isWholesale: true, retailPrice: 150, variantPrice: 180 }), 150);
});
