import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params; // order_id
    const admin = db();
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    // 1. Check order
    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (orderError || !order) {
      return NextResponse.json({ error: "訂單不存在" }, { status: 404 });
    }

    if (order.shipping_paid) {
      return NextResponse.json({ error: "已支付過運費" }, { status: 400 });
    }

    const shippingFee = (order.shipping_fee_intl || 0) + (order.box_fee || 0);
    if (shippingFee <= 0) {
      return NextResponse.json({ error: "無需支付運費" }, { status: 400 });
    }

    // 2. Check wallet
    const { data: wallet, error: walletError } = await admin
      .from("wallets")
      .select("balance_twd")
      .eq("user_id", user.id)
      .single();

    if (walletError || !wallet) {
      return NextResponse.json({ error: "錢包不存在" }, { status: 400 });
    }

    if (wallet.balance_twd < shippingFee) {
      return NextResponse.json({ error: `餘額不足，需要 NT$${shippingFee}` }, { status: 400 });
    }

    // 3. Process Payment
    // 3.1 Ledger
    const externalRef = `SHIP_PAY_${id}_${Date.now()}`;
    const { error: ledgerError } = await admin
      .from("wallet_ledger")
      .insert({
        user_id: user.id,
        type: "PAYMENT",
        amount_twd: -shippingFee,
        charge_type: "SHIPPING",
        external_ref: externalRef,
        note: `訂單 #${id} 補運費`
      });

    if (ledgerError) {
      return NextResponse.json({ error: "建立交易紀錄失敗: " + ledgerError.message }, { status: 500 });
    }

    // 3.2 Update Wallet
    const newBalance = wallet.balance_twd - shippingFee;
    const { error: updateWalletError } = await admin
      .from("wallets")
      .update({
        balance_twd: newBalance,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);

    if (updateWalletError) {
      return NextResponse.json({ error: "更新錢包餘額失敗" }, { status: 500 });
    }

    // 4. Update Order Payment Status
    const { error: updateOrderError } = await admin
      .from("orders")
      .update({
        shipping_paid: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (updateOrderError) {
      return NextResponse.json({ error: "更新訂單狀態失敗" }, { status: 500 });
    }

    return NextResponse.json({ success: true, new_balance: newBalance });

  } catch (err) {
    console.error("Pay shipping error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
