import { NextRequest, NextResponse } from "next/server";
import { db, UserError, withTransaction } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getCurrentUser } from "@/lib/auth";
import { resolveUnitPrice } from "@/lib/pricing";
import { getVisibleProductIds } from "@/lib/productAccess";
import { formatCvsAddress, isCheckoutShippingMethod, parseCvsStore, parseRecipient } from "@/lib/shipping";
import { saveRecipientToProfile } from "@/lib/profileShipping";

// 會員端：查詢訂單列表
export async function GET(request: NextRequest) {
  try {
    const admin = db();
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("tier, login_enabled, account_status")
      .eq("user_id", user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: "找不到會員資料" }, { status: 404 });
    }

    if ((profile as any).account_status === "LOCKED") {
      return NextResponse.json({ error: "帳號已被鎖定，請聯繫管理員" }, { status: 403 });
    }

    if (!(profile as any).login_enabled) {
      return NextResponse.json({ error: "系統無偵測到每月訂單，請聯繫管理員" }, { status: 403 });
    }

    // Guest 尚不能下單，視為沒有訂單（避免會員中心顯示載入失敗）
    if ((profile as any).tier === "guest") {
      return NextResponse.json([]);
    }

    // 查詢該會員的訂單
    const { data: orders, error } = await admin
      .from("orders")
      .select(`
        *,
        order_items (
          *,
          product:products (
            title_zh,
            title_original,
            sku,
            status
          )
        )
      `)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "查詢訂單失敗" }, { status: 500 });
    }

    // Fetch product images for items
    const list = orders || [];
    const productIds = list.flatMap((o: any) => o.order_items?.map((item: any) => item.product_id) || []).filter(Boolean);
    const imageMap = new Map<number, string[]>();

    if (productIds.length > 0) {
      const { data: imgs } = await admin
        .from("product_images")
        .select("product_id, url, sort")
        .in("product_id", productIds)
        .order("sort", { ascending: true });

      if (imgs) {
        const byProduct = new Map<number, { url: string; sort: number }[]>();
        imgs.forEach((img: any) => {
          if (!byProduct.has(img.product_id)) byProduct.set(img.product_id, []);
          byProduct.get(img.product_id)!.push(img);
        });
        byProduct.forEach((images, pid) => {
          imageMap.set(pid, images.sort((a, b) => a.sort - b.sort).map(i => i.url));
        });
      }
    }

    const result = list.map((o: any) => ({
      ...o,
      order_items: o.order_items?.map((item: any) => ({
        ...item,
        product: {
          ...item.product,
          images: imageMap.get(item.product_id) || []
        }
      }))
    }));

    return NextResponse.json(result);
  } catch (err) {
    console.error("GET /api/orders error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// 會員端：創建訂單（從錢包扣款）
export async function POST(request: NextRequest) {
  try {
    const admin = db();
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未登入" }, { status: 401 });
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("tier, login_enabled, account_status")
      .eq("user_id", user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: "找不到會員資料" }, { status: 404 });
    }

    if ((profile as any).account_status === "LOCKED") {
      return NextResponse.json({ error: "帳號已被鎖定，請聯繫管理員" }, { status: 403 });
    }

    if (!(profile as any).login_enabled) {
      return NextResponse.json({ error: "系統無偵測到每月訂單，請聯繫管理員" }, { status: 403 });
    }

    if ((profile as any).tier === "guest") {
      return NextResponse.json({ error: "請升級會員後才可下單" }, { status: 403 });
    }

    const body = await request.json();
    const { items, phone, note, recipient_name, shipping_method, cvs_store } = body;
    let { shipping_address } = body;

    // items: [{ product_id: number, qty: number, variant_id?: number, spec_name?: string }]
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "訂單項目不能為空" }, { status: 400 });
    }

    if (!isCheckoutShippingMethod(shipping_method)) {
      return NextResponse.json({ error: "請選擇物流方式" }, { status: 400 });
    }
    const store = shipping_method === "CVS" ? parseCvsStore(cvs_store) : null;
    if (shipping_method === "CVS") {
      if (!store) return NextResponse.json({ error: "請選擇 7-11 取貨門市" }, { status: 400 });
      shipping_address = formatCvsAddress(store);
    }

    // 驗證收件資訊（與註冊、會員資料同一套規則）
    if (!recipient_name || !phone || !shipping_address) {
      return NextResponse.json({ error: "請填寫完整的收件資訊" }, { status: 400 });
    }
    const recipient = parseRecipient({
      name: recipient_name,
      phone,
      method: shipping_method,
      address: shipping_address,
      cvsStore: store,
    });
    if (!recipient.ok) return NextResponse.json({ error: recipient.error }, { status: 400 });

    for (const item of items) {
      const validId = (v: unknown) => Number.isInteger(v) && (v as number) > 0;
      if (!validId(item?.product_id) || !validId(item?.qty)) {
        return NextResponse.json({ error: "商品數量必須大於 0" }, { status: 400 });
      }
      if (item.variant_id != null && !validId(item.variant_id)) {
        return NextResponse.json({ error: "商品規格錯誤" }, { status: 400 });
      }
    }

    const visibleIds = await getVisibleProductIds();
    if (visibleIds && items.some((item) => !visibleIds.includes(item.product_id))) {
      return NextResponse.json({ error: "購物車內有不在可瀏覽分類的商品，請移除後再結帳" }, { status: 403 });
    }

    const isWholesale = profile.tier === "wholesale" || profile.tier === "vip";
    const externalRef = `ORDER_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

    // 扣庫存、扣款、建立訂單在同一個交易內，任何一步失敗都會全部還原
    const { orderId, totalAmount, newBalance } = await withTransaction(async (client) => {
      const { rows: wallets } = await client.query("SELECT balance_twd FROM wallets WHERE user_id = $1 FOR UPDATE", [user.id]);
      if (!wallets[0]) throw new UserError("錢包不存在，請先儲值");
      const balance: number = wallets[0].balance_twd;

      let total = 0;
      const lines: Array<{ productId: number; qty: number; unitPrice: number; variantId: number | null; specName: string | null }> = [];

      // 固定依規格 id 順序扣庫存，避免同時下單互相鎖死
      const sorted = [...items].sort((a, b) => (a.variant_id ?? 0) - (b.variant_id ?? 0));
      for (const { product_id, qty, variant_id } of sorted) {
        const { rows: products } = await client.query(
          `SELECT COALESCE(title_zh, title_original, sku) AS title, wholesale_price_twd, retail_price_twd, moq, status,
                  (is_limited_time AND limited_time_end < now()) AS expired,
                  EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id) AS has_variants
             FROM products p WHERE id = $1`,
          [product_id]
        );
        const product = products[0];
        if (!product) throw new UserError(`商品 ${product_id} 不存在`);
        if (product.status !== "published") throw new UserError(`「${product.title}」未上架`);
        if (product.expired) throw new UserError(`「${product.title}」已結束販售`);
        if (product.moq && qty < product.moq) throw new UserError(`「${product.title}」最小訂購量為 ${product.moq}`);
        if (product.has_variants && !variant_id) throw new UserError(`「${product.title}」請選擇規格`);

        let variant: { name: string | null; price: number | null } | null = null;
        if (variant_id) {
          const { rows } = await client.query("SELECT name, price FROM product_variants WHERE id = $1 AND product_id = $2", [
            variant_id,
            product_id,
          ]);
          variant = rows[0] ?? null;
          if (!variant) throw new UserError(`「${product.title}」的規格已變更，請重新加入購物車`);
          const { rowCount } = await client.query(
            "UPDATE product_variants SET stock = stock - $2, updated_at = now() WHERE id = $1 AND stock >= $2",
            [variant_id, qty]
          );
          if (!rowCount) throw new UserError(`「${product.title}」（規格：${variant.name || "未命名"}）庫存不足`);
        }

        const unitPrice = resolveUnitPrice({
          isWholesale,
          wholesalePrice: product.wholesale_price_twd,
          retailPrice: product.retail_price_twd,
          variantPrice: variant?.price,
        });
        if (unitPrice <= 0) throw new UserError(`「${product.title}」價格無效`);

        total += unitPrice * qty;
        lines.push({ productId: product_id, qty, unitPrice, variantId: variant_id ?? null, specName: variant?.name ?? null });
      }

      if (balance < total) throw new UserError(`餘額不足，需要 NT$${total}，目前餘額 NT$${balance}`);

      const { rows: orders } = await client.query(
        `INSERT INTO orders (user_id, status, total_twd, tracking_summary, recipient_name, recipient_phone, shipping_address,
                             shipping_method, cvs_store_id, cvs_store_name, cvs_store_address)
         VALUES ($1, 'PENDING', $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [user.id, total, note || null, recipient.value.name, recipient.value.phone, shipping_address, shipping_method,
         store?.id ?? null, store?.name ?? null, store?.address ?? null]
      );
      const id: number = orders[0].id;
      // 本次收件資訊記為會員預設，下次結帳自動帶入
      await saveRecipientToProfile(user.id, recipient.value, client);
      await client.query(
        `WITH hold AS (
           INSERT INTO wallet_holds (user_id, order_id, state, amount_total_twd) VALUES ($1, $2, 'FROZEN', $3) RETURNING id
         ) UPDATE orders SET hold_id = (SELECT id FROM hold) WHERE id = $2`,
        [user.id, id, total]
      );
      await client.query(
        "INSERT INTO wallet_ledger (user_id, type, amount_twd, charge_type, external_ref) VALUES ($1, 'HOLD', $2, 'PRODUCT', $3)",
        [user.id, total, externalRef]
      );
      await client.query("UPDATE wallets SET balance_twd = balance_twd - $2, updated_at = now() WHERE user_id = $1", [user.id, total]);
      for (const line of lines) {
        await client.query(
          // 選 7-11 時預先帶入商品層級物流方式；宅配由管理員抵台後再指定物流商
          `INSERT INTO order_items (order_id, product_id, qty, unit_price_twd, variant_id, spec_name, shipping_method)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, line.productId, line.qty, line.unitPrice, line.variantId, line.specName, shipping_method === "CVS" ? "CVS" : null]
        );
      }
      await client.query("UPDATE profiles SET last_purchase_date = now() WHERE user_id = $1", [user.id]);
      return { orderId: id, totalAmount: total, newBalance: balance - total };
    });

    // 發送訂單確認信
    console.log("Attempting to send order confirmation email. User email:", user.email);
    if (user.email) {
      const emailResult = await sendEmail(user.email, 'order_created', {
        name: recipient_name || '會員',
        order_id: orderId,
        amount: totalAmount,
      });
      console.log("Email send result:", emailResult);
    } else {
      console.log("User has no email, skipping order confirmation email.");
    }

    return NextResponse.json({
      success: true,
      order_id: orderId,
      total_amount: totalAmount,
      new_balance: newBalance,
    });
  } catch (err) {
    if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST /api/orders error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
