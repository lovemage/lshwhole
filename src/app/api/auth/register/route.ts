import { NextRequest, NextResponse } from "next/server";
import { createUser, isValidEmail, isValidPassword, normalizeEmail, verifyRegisterCode } from "@/lib/auth";
import { parseRecipient } from "@/lib/shipping";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body?.email);

    if (!isValidEmail(email)) return NextResponse.json({ error: "Email 格式不正確" }, { status: 400 });
    if (!isValidPassword(body?.password)) return NextResponse.json({ error: "密碼至少 8 碼" }, { status: 400 });
    const recipient = parseRecipient({
      name: body?.displayName,
      phone: body?.phone,
      method: body?.shippingMethod,
      address: body?.deliveryAddress,
      cvsStore: body?.cvsStore,
    });
    if (!recipient.ok) return NextResponse.json({ error: recipient.error }, { status: 400 });
    if (body?.termsAccepted !== true) {
      return NextResponse.json({ error: "請同意服務條款和隱私政策" }, { status: 400 });
    }
    // 最後才驗證碼：前面的格式錯誤不會消耗驗證次數
    if (!(await verifyRegisterCode(email, body?.code))) {
      return NextResponse.json({ error: "Email 驗證碼錯誤或已過期" }, { status: 400 });
    }

    const result = await createUser({
      email,
      password: body.password,
      displayName: recipient.value.name,
      phone: recipient.value.phone,
      deliveryAddress: recipient.value.address,
      shippingMethod: recipient.value.method,
      cvsStore: recipient.value.cvsStore,
      termsAccepted: true,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/auth/register error:", err);
    return NextResponse.json({ error: "註冊失敗，請稍後重試" }, { status: 500 });
  }
}
