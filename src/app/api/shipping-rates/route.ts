import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// 結帳頁用：國內運費費率（每箱/TWD），僅回傳國內費率
export async function GET() {
  try {
    const { data, error } = await db().from("shipping_settings").select("key, value");
    if (error) return NextResponse.json({ error: "讀取運費設定失敗" }, { status: 500 });
    const rates: Record<string, number> = {};
    (data || []).forEach((row: { key: string; value: unknown }) => {
      if (row.key.startsWith("rate_dom_")) rates[row.key] = Number(row.value) || 0;
    });
    return NextResponse.json(rates);
  } catch (err) {
    console.error("GET /api/shipping-rates error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
