/** Toybox 商品內頁的描述圖（長圖）。內頁不需登入即可讀取，圖片多放在外部網域 toytop.godohosting.com。 */

const FETCH_TIMEOUT_MS = 20000;
const FETCH_CONCURRENCY = 5;

export const isToyboxProductUrl = (url: string | null | undefined): url is string => {
  try {
    const parsed = new URL(url || "");
    return /^https?:$/.test(parsed.protocol) && /^(www\.)?toybox\.kr$/i.test(parsed.hostname);
  } catch {
    return false;
  }
};

/**
 * 取「商品詳情」到「相關商品」分頁之間的圖片。
 * 來源頁的 div 沒有正確對齊，長圖可能落在 .prd-detail 之外，因此以區段而非 DOM 階層判斷。
 */
export function extractToyboxDescriptionImages(html: string, pageUrl: string): string[] {
  const start = html.search(/class=["'][^"']*\bprd-detail\b/i);
  if (start < 0) return [];
  const rest = html.slice(start);
  const end = rest.search(/id=["']detailRelation["']/i);
  // 找不到結尾時不猜測，避免把相關商品與頁尾圖示當成描述圖
  if (end < 0) return [];

  const section = rest
    .slice(0, end)
    .replace(/<!--[\s\S]*?-->/g, "")
    // 全站共用公告圖，不屬於商品描述
    .replace(/<div[^>]*class=["'][^"']*\bdetail-common-info\b[\s\S]*?<\/div>/gi, "");

  const urls = new Set<string>();
  for (const [tag] of section.matchAll(/<img\b[^>]*>/gi)) {
    const src = /\s(?:data-src|data-original|ec-data-src)\s*=\s*["']([^"']+)["']/i.exec(tag)
      || /\ssrc\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!src) continue;
    try {
      const url = new URL(src[1].trim().replace(/&amp;/g, "&"), pageUrl);
      if (!/^https?:$/.test(url.protocol)) continue;
      url.protocol = "https:"; // 本站為 HTTPS，避免混合內容被瀏覽器擋下
      urls.add(url.toString());
    } catch {
      // 忽略無法解析的網址
    }
  }
  return [...urls];
}

export async function fetchToyboxDescriptionImages(productUrl: string): Promise<string[]> {
  if (!isToyboxProductUrl(productUrl)) throw new Error("不是 Toybox 商品網址");
  const res = await fetch(productUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`來源回應 ${res.status}`);
  return extractToyboxDescriptionImages(await res.text(), productUrl);
}

export type ToyboxImagesResult = { images: string[]; error: string | null };

/** 同時最多讀取數頁；單一商品失敗不影響其他商品。回傳順序與輸入相同。 */
export async function fetchToyboxDescriptionImagesBatch(productUrls: string[]): Promise<ToyboxImagesResult[]> {
  const results: ToyboxImagesResult[] = new Array(productUrls.length);
  let next = 0;
  const worker = async () => {
    while (next < productUrls.length) {
      const index = next++;
      try {
        results[index] = { images: await fetchToyboxDescriptionImages(productUrls[index]), error: null };
      } catch (err) {
        results[index] = { images: [], error: err instanceof Error ? err.message : "讀取失敗" };
      }
    }
  };
  await Promise.all(Array.from({ length: FETCH_CONCURRENCY }, worker));
  return results;
}
