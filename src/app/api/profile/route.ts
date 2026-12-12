import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { saveRecipientToProfile } from "@/lib/profileShipping";
import { parseRecipient } from "@/lib/shipping";

const SHIPPING_COLUMNS = "shipping_method, cvs_store_id, cvs_store_name, cvs_store_address";

// 會員端：讀取自己的個人資料
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    const admin = db();

    // 讀取會員資料
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select(`user_id, email, display_name, phone, delivery_address, ${SHIPPING_COLUMNS}, tier, is_admin, account_status, login_enabled, last_purchase_date, created_at, wholesale_upgrade_requested_at, wholesale_upgrade_status`)
      .eq("user_id", user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: "找不到會員資料" }, { status: 404 });
    }

    const { data: wallet } = await admin
      .from("wallets")
      .select("balance_twd")
      .eq("user_id", user.id)
      .maybeSingle();

    return NextResponse.json({ ...profile, balance_twd: wallet?.balance_twd ?? 0 });
  } catch (err) {
    console.error("GET /api/profile error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// 會員端：更新自己的個人資料
export async function PUT(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const recipient = parseRecipient({
      name: body?.display_name,
      phone: body?.phone,
      method: body?.shipping_method,
      address: body?.delivery_address,
      cvsStore: body?.cvs_store,
    });
    if (!recipient.ok) {
      return NextResponse.json({ error: recipient.error }, { status: 400 });
    }

    await saveRecipientToProfile(user.id, recipient.value);

    const { data: profile, error: updateError } = await db()
      .from("profiles")
      .select(`user_id, email, display_name, phone, delivery_address, ${SHIPPING_COLUMNS}, tier, account_status, login_enabled, last_purchase_date`)
      .eq("user_id", user.id)
      .single();

    if (updateError || !profile) {
      return NextResponse.json(
        { error: "更新會員資料失敗" },
        { status: 500 }
      );
    }

    return NextResponse.json(profile);
  } catch (err) {
    console.error("PUT /api/profile error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

