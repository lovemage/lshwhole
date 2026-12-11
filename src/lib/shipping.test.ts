import assert from "node:assert/strict";
import test from "node:test";
import { buildCvsCallbackHtml, formatCvsAddress, isCheckoutShippingMethod, parseCvsStore } from "./shipping";

test("只接受結帳可選的物流方式", () => {
  assert.equal(isCheckoutShippingMethod("CVS"), true);
  assert.equal(isCheckoutShippingMethod("HOME"), true);
  assert.equal(isCheckoutShippingMethod("POST"), false);
  assert.equal(isCheckoutShippingMethod(undefined), false);
});

test("門市資料需有數字店號與店名", () => {
  assert.deepEqual(parseCvsStore({ id: " 123456 ", name: "鑫台北", address: "台北市中正區" }), {
    id: "123456",
    name: "鑫台北",
    address: "台北市中正區",
  });
  assert.equal(parseCvsStore({ id: "abc", name: "鑫台北" }), null);
  assert.equal(parseCvsStore({ id: "123456", name: "  " }), null);
  assert.equal(parseCvsStore(null), null);
});

test("門市地址格式", () => {
  assert.equal(formatCvsAddress({ id: "123456", name: "鑫台北", address: "台北市" }), "7-11 鑫台北門市（店號 123456） 台北市");
});

test("callback 頁面會跳脫門市資料中的 HTML", () => {
  const html = buildCvsCallbackHtml({ id: "123456", name: "</script><script>alert(1)</script>", address: "" });
  assert.equal(html.includes("</script><script>alert(1)"), false);
});
