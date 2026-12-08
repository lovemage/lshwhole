import { NextRequest, NextResponse } from "next/server";
import { isValidPassword, resetPassword } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token : "";
    if (!isValidPassword(body?.password)) return NextResponse.json({ error: "密碼至少 8 碼" }, { status: 400 });
    if (!token || !(await resetPassword(token, body.password))) {
      return NextResponse.json({ error: "重設連結無效或已過期，請重新申請。" }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/auth/reset-password error:", err);
    return NextResponse.json({ error: "重設失敗，請稍後重試" }, { status: 500 });
  }
}
