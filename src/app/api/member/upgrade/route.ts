import { NextRequest, NextResponse } from "next/server";
import { UserError, withTransaction } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getAgencyFee, RETAIL_MIN_BALANCE, WHOLESALE_MIN_BALANCE } from "@/lib/upgradeRules";

/**
 * POST /api/member/upgrade
 * Guest → Retail：儲值金 >= 1,500 元
 * Retail → Wholesale：儲值金 >= 5,000 元 + 代理費（後台設定），代理費從錢包扣除
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "未登入" }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const target = body?.target_tier;
    if (target !== "retail" && target !== "wholesale") {
      return NextResponse.json({ error: "無效的升級目標" }, { status: 400 });
    }

    const fee = target === "wholesale" ? await getAgencyFee() : 0;
    const required = target === "wholesale" ? WHOLESALE_MIN_BALANCE + fee : RETAIL_MIN_BALANCE;

    const remaining = await withTransaction(async (client) => {
      // 鎖定會員資料，避免重複點擊造成重複扣款
      const { rows: profiles } = await client.query(
        "SELECT tier, login_enabled FROM profiles WHERE user_id = $1 FOR UPDATE",
        [user.id]
      );
      const profile = profiles[0];
      if (!profile) throw new UserError("找不到會員資料", 404);
      if (!profile.login_enabled) throw new UserError("系統無偵測到每月訂單，請聯繫管理員", 403);
      if (target === "retail" && profile.tier !== "guest") throw new UserError("只有 Guest 會員可以升級為 Retail");
      if (target === "wholesale" && profile.tier !== "retail") throw new UserError("只有 Retail 會員可以升級為 Wholesale");

      // 從未儲值的會員沒有錢包，餘額視為 0
      const { rows: wallets } = await client.query("SELECT balance_twd FROM wallets WHERE user_id = $1 FOR UPDATE", [user.id]);
      const balance: number = wallets[0]?.balance_twd ?? 0;
      if (balance < required) {
        const detail =
          target === "wholesale"
            ? `（儲值 ${WHOLESALE_MIN_BALANCE.toLocaleString("en-US")} + 代理費 ${fee.toLocaleString("en-US")}）`
            : "";
        throw new UserError(`儲值金額不足，需要至少 ${required.toLocaleString("en-US")} 元${detail}`, 400, {
          required,
          current: balance,
        });
      }

      if (fee > 0) {
        await client.query("UPDATE wallets SET balance_twd = balance_twd - $2, updated_at = now() WHERE user_id = $1", [user.id, fee]);
        await client.query(
          "INSERT INTO wallet_ledger (user_id, type, amount_twd, description) VALUES ($1, 'DEBIT', $2, 'Wholesale 會員升級代理費')",
          [user.id, fee]
        );
      }
      await client.query(
        "UPDATE profiles SET tier = $2, tier_upgraded_at = now(), tier_upgraded_from = $3, updated_at = now() WHERE user_id = $1",
        [user.id, target, profile.tier]
      );
      return balance - fee;
    });

    return NextResponse.json({
      success: true,
      message: `成功升級為 ${target === "wholesale" ? "Wholesale" : "Retail"} 會員`,
      new_tier: target,
      ...(target === "wholesale" ? { agency_fee_paid: fee, remaining_balance: remaining } : {}),
    });
  } catch (err) {
    if (err instanceof UserError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("POST /api/member/upgrade error:", err);
    return NextResponse.json({ error: "升級失敗，請稍後再試" }, { status: 500 });
  }
}
