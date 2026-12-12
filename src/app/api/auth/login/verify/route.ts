import { NextRequest, NextResponse } from "next/server";
import { verifyLoginCode } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const result = await verifyLoginCode(body?.code);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/auth/login/verify error:", err);
    return NextResponse.json({ error: "驗證服務異常，請稍後重試" }, { status: 500 });
  }
}
