import { NextRequest } from "next/server";
import { buildCvsCallbackHtml, parseCvsStore } from "@/lib/shipping";

// 7-11 電子地圖選完門市後，由客人的瀏覽器將門市資料送回這裡（通常為表單 POST）
const respond = (fields: { id?: unknown; name?: unknown; address?: unknown }) =>
  new Response(buildCvsCallbackHtml(parseCvsStore(fields)), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  return respond({
    id: form?.get("storeid"),
    name: form?.get("storename"),
    address: form?.get("storeaddress"),
  });
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  return respond({ id: q.get("storeid"), name: q.get("storename"), address: q.get("storeaddress") });
}
