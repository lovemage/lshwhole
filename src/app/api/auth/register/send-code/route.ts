import { NextRequest, NextResponse } from "next/server";
import { isValidEmail, normalizeEmail, sendRegisterCode } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body?.email);
    if (!isValidEmail(email)) return NextResponse.json({ error: "Email 格式不正確" }, { status: 400 });

    const result = await sendRegisterCode(email);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/auth/register/send-code error:", err);
    return NextResponse.json({ error: "驗證碼寄送失敗，請稍後重試" }, { status: 500 });
  }
}
