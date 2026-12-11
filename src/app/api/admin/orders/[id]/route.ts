import { NextRequest, NextResponse } from "next/server";
import { db, withTransaction } from "@/lib/db";
import { denyNonAdmin } from "@/lib/auth";

interface OrderItemRow {
  id: number;
  product_id: number;
  unit_price_twd: number;
  qty: number;
  refund_amount: number;
  product?: {
    id: number;
    title_zh: string | null;
    title_original: string | null;
    sku: string | null;
    original_url: string | null;
  } | {
    id: number;
    title_zh: string | null;
    title_original: string | null;
    sku: string | null;
    original_url: string | null;
  }[];
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const { id } = await params;
    const admin = db();

    const { data: order, error } = await admin
      .from("orders")
      .select("*")
      .eq("id", id)
      .single();

    if (error || !order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Fetch user profile
    const { data: profile } = await admin
      .from("profiles")
      .select("email, display_name")
      .eq("user_id", order.user_id)
      .single();

    // Fetch order items with product details
    const { data: items, error: itemsError } = await admin
      .from("order_items")
      .select(`
        *,
        product:products (
          id,
          title_zh,
          title_original,
          sku,
          original_url
        )
      `)
      .eq("order_id", id);

    if (itemsError) {
      console.error("Error fetching order items:", itemsError);
    }

    // Fetch product images
    const imageMap = new Map<number, string[]>();
    if (items && items.length > 0) {
      const productIds = items
        .map((item) => item.product_id)
        .filter((pid): pid is number => pid !== null && pid !== undefined);
      if (productIds.length > 0) {
        const { data: imgs, error: imgErr } = await admin
          .from("product_images")
          .select("product_id, url, sort")
          .in("product_id", productIds)
          .order("sort", { ascending: true });

        if (!imgErr && imgs) {
          const byProduct = new Map<number, { url: string; sort: number }[]>();
          imgs.forEach((img) => {
            const listArr = byProduct.get(img.product_id) || [];
            listArr.push({ url: img.url, sort: img.sort });
            byProduct.set(img.product_id, listArr);
          });

          byProduct.forEach((images, productId) => {
            const sortedUrls = images
              .sort((a, b) => (a.sort || 0) - (b.sort || 0))
              .map((img) => img.url?.replace(/^http:\/\//i, "https://"));
            imageMap.set(productId, sortedUrls);
          });
        }
      }
    }

    // Add images to items
    const itemsWithImages = (items || []).map((item: OrderItemRow) => {
      const productData = Array.isArray(item.product) ? item.product[0] : item.product;
      return {
        ...item,
        product: {
          id: productData?.id ?? null,
          title_zh: productData?.title_zh ?? null,
          title_original: productData?.title_original ?? null,
          sku: productData?.sku ?? null,
          original_url: productData?.original_url ?? null,
          images: imageMap.get(item.product_id) || [],
        },
      };
    });

    return NextResponse.json({
      ...order,
      user_email: profile?.email,
      user_display_name: profile?.display_name,
      order_items: itemsWithImages,
    });
  } catch (err) {
    console.error("GET order detail error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const { id } = await params;
    const admin = db();
    const body = await request.json();
    
    console.log("PUT /api/admin/orders/[id] body:", body);

    const {
      status,
      shipping_fee_intl,
      box_fee,
      box_count,
      tracking_number,
      shipping_method,
      recipient_name,
      recipient_phone,
      shipping_address,
    } = body;

    // Handle Status Change Logic
    if (status !== undefined) {
      const { data: currentOrder } = await admin
        .from("orders")
        .select("status, user_id, total_twd")
        .eq("id", id)
        .single();

      if (!currentOrder) {
        return NextResponse.json({ error: "訂單不存在" }, { status: 404 });
      }

      // Prevent changing from CANCELLED
      if (currentOrder.status === "CANCELLED" && status !== "CANCELLED") {
        return NextResponse.json({ error: "已取消的訂單無法更改狀態" }, { status: 400 });
      }

      // Handle Cancellation Refund
      if (status === "CANCELLED" && currentOrder.status !== "CANCELLED") {
        // 退款、回補庫存與改狀態在同一個交易內；鎖定訂單避免重複取消
        await withTransaction(async (client) => {
          const { rows: orders } = await client.query("SELECT user_id, status FROM orders WHERE id = $1 FOR UPDATE", [id]);
          if (!orders[0] || orders[0].status === "CANCELLED") return;

          // 只處理尚未退款的項目；已做缺貨退款的項目不回補庫存
          const { rows: items } = await client.query(
            `UPDATE order_items SET refund_amount = unit_price_twd * qty
              WHERE order_id = $1 AND COALESCE(refund_amount, 0) = 0
              RETURNING variant_id, qty, refund_amount`,
            [id]
          );
          items.sort((a, b) => (a.variant_id ?? 0) - (b.variant_id ?? 0));
          for (const item of items) {
            if (!item.variant_id) continue;
            await client.query("UPDATE product_variants SET stock = stock + $2, updated_at = now() WHERE id = $1", [item.variant_id, item.qty]);
          }

          const totalRefund = items.reduce((sum, item) => sum + item.refund_amount, 0);
          if (totalRefund > 0) {
            await client.query("UPDATE wallets SET balance_twd = balance_twd + $2, updated_at = now() WHERE user_id = $1", [
              orders[0].user_id,
              totalRefund,
            ]);
            await client.query(
              `INSERT INTO wallet_ledger (user_id, type, amount_twd, charge_type, external_ref, note)
               VALUES ($1, 'REFUND', $2, 'ORDER_CANCEL', $3, $4)`,
              [orders[0].user_id, totalRefund, `ORDER_CANCEL_${id}_${Date.now()}`, `訂單 #${id} 取消退款`]
            );
          }
          await client.query("UPDATE orders SET status = 'CANCELLED', updated_at = now() WHERE id = $1", [id]);
        });
      }
    }

    const updateData: Record<string, unknown> = {};
    if (status !== undefined) updateData.status = status;
    if (shipping_fee_intl !== undefined) updateData.shipping_fee_intl = shipping_fee_intl;
    if (box_fee !== undefined) updateData.box_fee = box_fee;
    if (box_count !== undefined) updateData.box_count = box_count;
    if (tracking_number !== undefined) updateData.tracking_number = tracking_number;
    if (shipping_method !== undefined) updateData.shipping_method = shipping_method;
    if (recipient_name !== undefined) updateData.recipient_name = recipient_name;
    if (recipient_phone !== undefined) updateData.recipient_phone = recipient_phone;
    if (shipping_address !== undefined) updateData.shipping_address = shipping_address;

    updateData.updated_at = new Date().toISOString();

    const { error } = await admin
      .from("orders")
      .update(updateData)
      .eq("id", id);

    if (error) {
      console.error("Update order error:", error);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("PUT order update error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
