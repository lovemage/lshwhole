import { NextResponse } from "next/server";
import { resendLoginCode } from "@/lib/auth";

export async function POST() {
  try {
    const result = await resendLoginCode();
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/auth/login/resend error:", err);
    return NextResponse.json({ error: "驗證碼寄送失敗，請稍後重試" }, { status: 500 });
  }
}
