import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getVisibleProductIds } from "@/lib/productAccess";
import { getCurrentUser } from "@/lib/auth";

/** 依會員等級決定可看到的價格：未登入／guest 無價格、retail 僅零售價 */
async function resolvePriceAccess(): Promise<"none" | "retail" | "wholesale"> {
  const user = await getCurrentUser();
  if (!user) return "none";
  if (user.isAdmin) return "wholesale";
  const { data: profile } = await db().from("profiles").select("tier").eq("user_id", user.id).single();
  const tier = (profile as { tier?: string } | null)?.tier;
  if (tier === "wholesale" || tier === "vip") return "wholesale";
  if (tier === "retail") return "retail";
  return "none";
}

/**
 * GET /api/hot-products
 * 查詢熱銷商品列表（公開 API，所有會員可訪問）
 */
export async function GET(request: NextRequest) {
  try {
    const admin = db();

    // 查詢標記為熱銷的商品，並關聯取得圖片
    const { data: hotProducts, error: productsError } = await admin
      .from("products")
      .select(`
        id,
        title_zh,
        title_original,
        retail_price_twd,
        wholesale_price_twd,
        is_hot,
        hot_order,
        status,
        product_images (
          url,
          sort
        )
      `)
      .eq("is_hot", true)
      .eq("status", "published")
      .order("hot_order", { ascending: true })
      .order("hot_marked_at", { ascending: false });

    if (productsError) {
      console.error("查詢熱銷商品失敗:", productsError);
      return NextResponse.json({ error: "查詢熱銷商品失敗" }, { status: 500 });
    }

    // 轉換格式以符合前端預期
    const visibleIds = await getVisibleProductIds();
    const priceAccess = await resolvePriceAccess();
    const formattedProducts = (hotProducts || []).filter((p: any) => !visibleIds || visibleIds.includes(p.id)).map((p: any) => {
      // 取得第一張圖片作為封面
      let coverImage = null;
      if (p.product_images && Array.isArray(p.product_images) && p.product_images.length > 0) {
        // 根據 sort 排序，取第一個
        const sortedImages = p.product_images.sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));
        coverImage = sortedImages[0].url;
      }

      return {
        id: p.id,
        title: p.title_zh || p.title_original || "未命名商品",
        retail_price_twd: priceAccess === "none" ? null : p.retail_price_twd,
        wholesale_price_twd: priceAccess === "wholesale" ? p.wholesale_price_twd : null,
        cover_image_url: coverImage,
      };
    });

    return NextResponse.json({ products: formattedProducts });

  } catch (err) {
    console.error("GET /api/hot-products error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
