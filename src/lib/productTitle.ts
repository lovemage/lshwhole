/**
 * 移除品名中的廠商品號：只刪除括號內為純數字者，例如「（41123）」「(976)」；
 * 「（老虎）」「（電視廣告）」這類文字括號保留。
 */
const VENDOR_CODE_PATTERN = /\s*[（(]\s*[0-9０-９][0-9０-９\s\-－]*[)）]/g;

export function stripVendorCode(title: string): string {
  return title.replace(VENDOR_CODE_PATTERN, "").replace(/\s{2,}/g, " ").trim();
}
