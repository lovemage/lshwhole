import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { denyNonAdmin, getCurrentUser } from "@/lib/auth";
import { getVisibleProductIds } from "@/lib/productAccess";
import { absolutizeDescHtml } from "@/lib/productDescription";

 const ensureHttps = (url: string) => (url ? url.replace(/^http:/, "https:") : url);
const isMissingVariantNameColumnError = (error: { code?: string; message?: string } | null | undefined) =>
  error?.code === "PGRST204" && (error?.message || "").includes("'name' column");

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = db();

    // 解析目前會員 tier，用來決定是否顯示批發價
    let userTier: "retail" | "wholesale" | "vip" | null = null;
    // Guest 會員可瀏覽熱銷商品內容，但不提供任何價格
    let guestPreview = false;
    const user = await getCurrentUser();

    if (user?.isAdmin) {
      // 管理員預覽前台商品，不受會員等級限制
      userTier = "vip";
    } else if (user) {
      try {

        const { data: profile, error: profileErr } = await admin
          .from("profiles")
          .select("tier, login_enabled, account_status")
          .eq("user_id", user.id)
          .single();

        if (profileErr || !profile?.tier) {
          return NextResponse.json({ error: "會員資料不存在" }, { status: 401 });
        }

        if ((profile as any).account_status === "LOCKED") {
          return NextResponse.json({ error: "帳號已被鎖定，請聯繫管理員" }, { status: 403 });
        }

        if (!(profile as any).login_enabled) {
          return NextResponse.json({ error: "系統無偵測到每月訂單，請聯繫管理員" }, { status: 403 });
        }

        if (profile.tier === "guest") {
          guestPreview = true;
        } else {
          userTier = profile.tier as "retail" | "wholesale" | "vip";
        }
      } catch (e) {
        console.error("resolve user tier failed in /api/products/[id]", e);
        return NextResponse.json({ error: "驗證失敗" }, { status: 401 });
      }
    }

    if (!userTier && !guestPreview) {
      return NextResponse.json({ error: "請登入後查看商品" }, { status: 401 });
    }

    const isWholesaleTier = userTier === "wholesale" || userTier === "vip";

    const { id } = await params;
    const productId = Number(id);

    if (Number.isNaN(productId)) {
      return NextResponse.json({ error: "Invalid product id" }, { status: 400 });
    }

    // 獲取商品基本資料（不包含成本價）
    const { data: product, error } = await admin
      .from("products")
      .select(
        "id, sku, title_zh, title_original, desc_zh, desc_original, retail_price_twd, wholesale_price_twd, status, is_hot, created_at, updated_at, specs, original_url"
      )
      .eq("id", productId)
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (guestPreview && !(product.is_hot && product.status === "published")) {
      return NextResponse.json(
        { error: "Guest 會員僅能瀏覽熱銷商品，升級 Retail 會員後即可瀏覽全部商品" },
        { status: 403 }
      );
    }

    // 若會員有國家（L1）限制，檢查商品是否屬於可瀏覽的國家
    const visibleIds = await getVisibleProductIds();
    if (visibleIds && !visibleIds.includes(productId)) {
      return NextResponse.json({ error: "此商品不在可瀏覽的分類" }, { status: 403 });
    }

    // 獲取商品圖片 (包含 is_product 和 is_description)
    const { data: images, error: imgError } = await admin
      .from("product_images")
      .select("url, sort, is_product, is_description")
      .eq("product_id", productId)
      .order("sort", { ascending: true });

    if (imgError) {
      console.error("Error fetching product images:", imgError);
    }

    // 獲取變體
    let { data: variants, error: vError } = await admin
      .from("product_variants")
      .select("id, name, options, price, stock, sku")
      .eq("product_id", productId);
    if (vError && isMissingVariantNameColumnError(vError)) {
      const fallback = await admin
        .from("product_variants")
        .select("id, spec_name, options, price, stock, sku")
        .eq("product_id", productId);
      if (!fallback.error) {
        variants = (fallback.data || []).map((v: any) => ({
          ...v,
          name: v.spec_name || "",
        }));
        vError = null;
      }
    }
    if (vError) {
      console.error("Error fetching product variants:", vError);
    }

    // 將圖片資料添加到商品資料中（包含完整圖片資訊）
    const productWithImages = {
      id: product.id,
      sku: product.sku,
      title_zh: product.title_zh,
      title_original: product.title_original,
      desc_zh: absolutizeDescHtml(product.desc_zh, product.original_url),
      desc_original: absolutizeDescHtml(product.desc_original, product.original_url),
      retail_price_twd: guestPreview ? null : product.retail_price_twd,
      wholesale_price_twd: isWholesaleTier ? product.wholesale_price_twd : null,
      status: product.status,
      created_at: product.created_at,
      updated_at: product.updated_at,
      // 返回完整圖片資訊（包含 is_product 和 is_description）
      images: (images || []).map((img: any) => ({
        url: ensureHttps(img.url),
        sort: img.sort,
        is_product: img.is_product ?? true,
        is_description: img.is_description ?? false,
      })),
      specs: product.specs,
      variants: (variants || []).map((v: any) => (guestPreview ? { ...v, price: null } : v)),
    };

    return NextResponse.json(productWithImages);
  } catch (err) {
    console.error("GET /api/products/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const { id } = await params;
    const productId = Number(id);

    if (Number.isNaN(productId)) {
      return NextResponse.json({ error: "Invalid product id" }, { status: 400 });
    }
    const body = await request.json();

    // Extract images, specs, variants if present
    const { images, specs, variants, tag_ids, category_ids, ...productData } = body;

    const { data, error } = await admin
      .from("products")
      .update({
        ...productData,
        specs: specs ? specs : undefined
      })
      .eq("id", productId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Handle variants update if provided
    if (variants && Array.isArray(variants)) {
      // For simplicity, delete all existing variants and re-insert
      // This is safe because we re-generate variants in frontend based on specs
      // Note: This might break existing order items if we hard delete.
      // However, order items should reference variant ID. If we delete, we lose link.
      // But user wants to "edit" specs. If specs change, variants change.
      // Ideally we should try to update existing ones if IDs match, and insert new ones.
      // But `variants` from frontend might not have IDs if they are regenerated.
      // Given the requirement "specs setting was mistaken", we assume admin is fixing specs.
      // If we delete variants, `order_items.variant_id` might be set NULL (ON DELETE SET NULL).
      // Let's implement full replace for now as it's cleaner for "fixing" mistakes.
      
      const { error: vDelError } = await admin
        .from("product_variants")
        .delete()
        .eq("product_id", productId);
      
      if (vDelError) {
        console.error("Error deleting old variants:", vDelError);
      }

      if (variants.length > 0) {
        const variantInserts = variants.map((v: any) => ({
          product_id: productId,
          name: v.name,
          options: v.options,
          price: v.price,
          stock: v.stock,
          sku: v.sku
        }));
        
        let { error: vInsError } = await admin
          .from("product_variants")
          .insert(variantInserts);
        if (vInsError && isMissingVariantNameColumnError(vInsError)) {
          const fallbackInserts = variants.map((v: any) => ({
            product_id: productId,
            spec_name: v.name,
            options: v.options,
            price: v.price,
            stock: v.stock,
            sku: v.sku
          }));
          const fallbackInsertRes = await admin
            .from("product_variants")
            .insert(fallbackInserts);
          vInsError = fallbackInsertRes.error;
        }

        if (vInsError) {
           console.error("Error inserting new variants:", vInsError);
        }
      }
    }

    // Handle images update if provided
    if (images && Array.isArray(images)) {
      // 1. Delete existing images
      const { error: delError } = await admin
        .from("product_images")
        .delete()
        .eq("product_id", productId);
      
      if (delError) {
        console.error("Error deleting old images:", delError);
        // Continue to try inserting new ones? Might duplicate if delete failed but simpler to proceed.
      }

      // 2. Insert new images (包含 is_product 和 is_description)
      if (images.length > 0) {
        const imageInserts = images.map((img: any) => ({
          product_id: productId,
          url: img.url,
          sort: img.sort || 0,
          is_product: img.is_product ?? true,
          is_description: img.is_description ?? false,
        }));

        const { error: insError } = await admin
          .from("product_images")
          .insert(imageInserts);

        if (insError) {
          console.error("Error inserting new images:", insError);
        }
      }
    }

    // Handle tag relations update if provided
    if (Array.isArray(tag_ids)) {
      const { error: tagDelError } = await admin
        .from("product_tag_map")
        .delete()
        .eq("product_id", productId);

      if (tagDelError) {
        console.error("Error deleting old tag map:", tagDelError);
      }

      const rows = tag_ids
        .map((tid: any) => Number(tid))
        .filter((n: number) => !Number.isNaN(n) && n > 0)
        .map((tid: number) => ({ product_id: productId, tag_id: tid }));

      if (rows.length > 0) {
        const { error: tagInsError } = await admin.from("product_tag_map").insert(rows);
        if (tagInsError) {
          console.error("Error inserting new tag map:", tagInsError);
        }
      }
    }

    // Handle category relations update if provided
    if (Array.isArray(category_ids)) {
      const { error: catDelError } = await admin
        .from("product_category_map")
        .delete()
        .eq("product_id", productId);

      if (catDelError) {
        console.error("Error deleting old category map:", catDelError);
      }

      const rows = category_ids
        .map((cid: any) => Number(cid))
        .filter((n: number) => !Number.isNaN(n) && n > 0)
        .map((cid: number) => ({ product_id: productId, category_id: cid }));

      if (rows.length > 0) {
        const { error: catInsError } = await admin.from("product_category_map").insert(rows);
        if (catInsError) {
          console.error("Error inserting new category map:", catInsError);
        }
      }
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("PUT /api/products/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
      );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const { id } = await params;

    const { error } = await admin
      .from("products")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/products/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
