import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { denyNonAdmin } from "@/lib/auth";

// 管理端：批發升級申請資格設定（文字規則 / 銀行帳號 / 代理費）
export async function GET(req: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const { data, error } = await admin
      .from("settings_business_info")
      .select("bank_account_text, wholesale_upgrade_rules, wholesale_agent_fee_twd, line_link")
      .eq("id", true)
      .maybeSingle();

    if (error) {
      console.error("GET /api/admin/upgrade-settings error:", error);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (!data) {
      return NextResponse.json({ data: null });
    }

    return NextResponse.json({
      data: {
        rules_text: data.wholesale_upgrade_rules,
        bank_account_info: data.bank_account_text,
        agent_fee_twd: data.wholesale_agent_fee_twd,
        line_link: data.line_link,
      },
    });
  } catch (err) {
    console.error("GET /api/admin/upgrade-settings error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const body = await req.json().catch(() => ({} as Record<string, unknown>));

    // 只更新有傳入的欄位（銀行帳號已移至「支付設定」，此處未傳入時不可覆蓋為 null）
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ("rules_text" in body) patch.wholesale_upgrade_rules = typeof body.rules_text === "string" ? body.rules_text : null;
    if ("bank_account_info" in body)
      patch.bank_account_text = typeof body.bank_account_info === "string" ? body.bank_account_info : null;
    if ("line_link" in body) patch.line_link = typeof body.line_link === "string" ? body.line_link : null;

    const rawFee = body.agent_fee_twd;
    if ("agent_fee_twd" in body) patch.wholesale_agent_fee_twd = null;
    if (rawFee !== undefined && rawFee !== null && rawFee !== "") {
      const n = Number(rawFee);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json(
          { error: "agent_fee_twd 必須為 >= 0 的數字" },
          { status: 400 }
        );
      }
      patch.wholesale_agent_fee_twd = Math.floor(n);
    }

    const { data, error } = await admin
      .from("settings_business_info")
      .upsert({ id: true, ...patch })
      .select("bank_account_text, wholesale_upgrade_rules, wholesale_agent_fee_twd, line_link")
      .single();

    if (error) {
      console.error("PUT /api/admin/upgrade-settings error:", error);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      data: {
        rules_text: data.wholesale_upgrade_rules,
        bank_account_info: data.bank_account_text,
        agent_fee_twd: data.wholesale_agent_fee_twd,
        line_link: data.line_link,
      },
    });
  } catch (err) {
    console.error("PUT /api/admin/upgrade-settings error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
