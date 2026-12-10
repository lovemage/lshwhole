/**
 * 爬蟲匯入的描述 HTML 可能含來源站相對路徑（如 Kids Village 的 <img src="/data/item/...">），
 * 依商品原始網址補成絕對網址，避免在本站變成破圖。
 */
export function absolutizeDescHtml(html: string | null, originalUrl: string | null): string | null {
  if (!html || !originalUrl) return html;
  let origin: string;
  try {
    origin = new URL(originalUrl).origin;
  } catch {
    return html;
  }
  return html.replace(/(\s(?:src|href)\s*=\s*["'])\/(?!\/)/gi, `$1${origin}/`);
}
