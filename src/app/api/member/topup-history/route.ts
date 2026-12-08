import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";

// 會員端：自己的儲值紀錄，以及待審核／已拒絕的申請
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "未登入" }, { status: 401 });

    const [ledger, requests] = await Promise.all([
      db()
        .from("wallet_ledger")
        .select("id, type, amount_twd, external_ref, note, created_at")
        .eq("user_id", user.id)
        .eq("type", "TOPUP")
        .order("created_at", { ascending: false }),
      db()
        .from("wallet_topup_requests")
        .select("id, amount_twd, status, created_at, bank_account_last_5, note")
        .eq("user_id", user.id)
        .in("status", ["PENDING", "REJECTED"])
        .order("created_at", { ascending: false }),
    ]);
    const error = ledger.error || requests.error;
    if (error) throw new Error(error.message);
    return NextResponse.json({ ledger: ledger.data, requests: requests.data });
  } catch (err) {
    console.error("GET /api/member/topup-history error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
