// 結帳時客人可選的物流方式；國內運費依後台「運費管理」費率，商品抵台後才與國際運費一併收取。
export const CHECKOUT_SHIPPING_METHODS = ["CVS", "HOME"] as const;
export type CheckoutShippingMethod = (typeof CHECKOUT_SHIPPING_METHODS)[number];

export const SHIPPING_METHOD_LABELS: Record<string, string> = {
  CVS: "7-11 超商取貨",
  HOME: "宅配到府",
  POST: "郵政宅配",
  BLACK_CAT: "黑貓宅配",
  HSINCHU: "新竹貨運",
  WHOLESALE_STORE: "批發客賣貨便",
};

export const shippingMethodLabel = (method: string | null | undefined) =>
  method ? SHIPPING_METHOD_LABELS[method] ?? method : "";

export const isCheckoutShippingMethod = (v: unknown): v is CheckoutShippingMethod =>
  typeof v === "string" && (CHECKOUT_SHIPPING_METHODS as readonly string[]).includes(v);

export interface CvsStore {
  id: string;
  name: string;
  address: string;
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** 驗證 7-11 門市資料；門市代號為數字。不合法時回傳 null。 */
export const parseCvsStore = (input: { id?: unknown; name?: unknown; address?: unknown } | null | undefined): CvsStore | null => {
  if (!input) return null;
  const id = clean(input.id, 20);
  const name = clean(input.name, 100);
  const address = clean(input.address, 200);
  if (!/^\d{3,10}$/.test(id) || !name) return null;
  return { id, name, address };
};

export const formatCvsAddress = (store: CvsStore) =>
  `7-11 ${store.name}門市（店號 ${store.id}）${store.address ? ` ${store.address}` : ""}`;

/** 7-11 交貨便電子地圖：選完門市後會以表單 POST storeid / storename / storeaddress 到 callbackUrl。 */
export const buildCvsMapUrl = (callbackUrl: string) =>
  `https://emap.presco.com.tw/c2cemap.ashx?eshopid=870&servicetype=1&url=${encodeURIComponent(callbackUrl)}`;

export const CVS_STORE_STORAGE_KEY = "lsx_cvs_store";
/** 無法開新視窗、改在同分頁開地圖時設定（sessionStorage），callback 據此導回結帳頁。 */
export const CVS_SAME_TAB_KEY = "lsx_cvs_same_tab";
export const CVS_MESSAGE_TYPE = "lsx-cvs-store";

/**
 * callback 回傳的頁面：
 * - 有 opener：postMessage 回結帳頁並關窗。
 * - 同分頁開地圖：暫存門市後導回 /checkout。
 * - 新視窗但 opener 被瀏覽器清掉：暫存門市（原結帳頁會收到 storage 事件）並嘗試關窗。
 */
export const buildCvsCallbackHtml = (store: CvsStore | null) => {
  const payload = JSON.stringify(store).replace(/</g, "\\u003c");
  const k = (v: string) => JSON.stringify(v);
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>門市選擇</title></head>
<body style="font-family:sans-serif;padding:24px;line-height:1.6">
<p id="msg">${store ? "門市選擇完成，正在返回結帳頁…" : "未取得門市資料，請關閉此視窗後重新選擇。"}</p>
<script>
(function () {
  var store = ${payload};
  if (!store) return;
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: ${k(CVS_MESSAGE_TYPE)}, store: store }, window.location.origin);
      window.close();
      return;
    }
  } catch (e) {}
  try { localStorage.setItem(${k(CVS_STORE_STORAGE_KEY)}, JSON.stringify(store)); } catch (e) {}
  var sameTab = false;
  try { sameTab = sessionStorage.getItem(${k(CVS_SAME_TAB_KEY)}) === "1"; sessionStorage.removeItem(${k(CVS_SAME_TAB_KEY)}); } catch (e) {}
  if (sameTab) { window.location.replace("/checkout"); return; }
  document.getElementById("msg").textContent = "門市選擇完成，請關閉此視窗並回到結帳頁。";
  window.close();
})();
</script></body></html>`;
};
