import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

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
      .select("user_id, email, display_name, phone, delivery_address, tier, is_admin, account_status, login_enabled, last_purchase_date, created_at, wholesale_upgrade_requested_at, wholesale_upgrade_status")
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

    const body = await request.json();
    const { display_name, phone, delivery_address } = body;

    const admin = db();

    // 準備更新資料
    const updateData: {
      display_name?: string;
      phone?: string;
      delivery_address?: string;
      updated_at: string;
    } = {
      updated_at: new Date().toISOString(),
    };

    if (display_name !== undefined) updateData.display_name = display_name;
    if (phone !== undefined) updateData.phone = phone;
    if (delivery_address !== undefined) updateData.delivery_address = delivery_address;

    // 更新會員資料
    const { data: profile, error: updateError } = await admin
      .from("profiles")
      .update(updateData)
      .eq("user_id", user.id)
      .select("user_id, email, display_name, phone, delivery_address, tier, account_status, login_enabled, last_purchase_date")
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

