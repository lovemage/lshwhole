import { NextRequest, NextResponse } from "next/server";
import { login, normalizeEmail } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === "string" ? body.password.slice(0, 200) : "";
    if (!email || !password) {
      return NextResponse.json({ error: "請輸入 Email 與密碼" }, { status: 400 });
    }

    const result = await login(email, password, Boolean(body?.remember));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true, requireCode: result.requireCode });
  } catch (err) {
    console.error("POST /api/auth/login error:", err);
    return NextResponse.json({ error: "登入服務異常，請稍後重試" }, { status: 500 });
  }
}
