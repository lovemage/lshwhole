import { NextRequest, NextResponse } from "next/server";
import { denyNonAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { backfillToyboxLongImages } from "@/lib/doso/toyboxBackfill";

export const runtime = "nodejs";

/** 分批補抓 Toybox 長圖；前端以 nextAfterId 接續呼叫直到 null。 */
export async function POST(request: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => ({}));
    const afterId = Number(body?.after_id ?? 0);
    if (!Number.isInteger(afterId) || afterId < 0) {
      return NextResponse.json({ error: "after_id 格式錯誤" }, { status: 400 });
    }
    return NextResponse.json(await backfillToyboxLongImages(pool(), { afterId }));
  } catch (err) {
    console.error("POST /api/admin/products/backfill-long-images error:", err);
    return NextResponse.json({ error: "補抓長圖失敗，請稍後再試" }, { status: 500 });
  }
}
