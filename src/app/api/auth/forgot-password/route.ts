import { NextRequest, NextResponse } from "next/server";
import { createPasswordResetToken, normalizeEmail } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body?.email);
  if (!email) return NextResponse.json({ error: "請輸入 Email" }, { status: 400 });

  try {
    const token = await createPasswordResetToken(email);
    if (token) {
      // 不使用請求的 Host 組連結，避免被偽造
      const origin = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://lshwholesale.com").replace(/\/$/, "");
      await sendEmail(email, "password_reset", { reset_link: `${origin}/reset-password?token=${token}` });
    }
  } catch (err) {
    console.error("POST /api/auth/forgot-password error:", err);
  }
  // 無論 Email 是否存在都回相同結果
  return NextResponse.json({ success: true });
}
