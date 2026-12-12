import { NextRequest, NextResponse } from "next/server";
import { denyNonAdmin } from "@/lib/auth";
import { getAdminPaymentSettings, PaymentSettingsError, savePaymentSettings } from "@/lib/paymentSettings";

// 管理端：支付設定（信用卡開關、綠界參數、匯款銀行帳號）
export async function GET() {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    return NextResponse.json({ data: await getAdminPaymentSettings() });
  } catch (err) {
    console.error("GET /api/admin/payment-settings error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    return NextResponse.json({ data: await savePaymentSettings(body) });
  } catch (err) {
    if (err instanceof PaymentSettingsError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("PUT /api/admin/payment-settings error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
