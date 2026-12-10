import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { denyNonAdmin, getCurrentUser } from "@/lib/auth";
import { getVisibleProductIds } from "@/lib/productAccess";

 const ensureHttps = (url: string) => (url ? url.replace(/^http:/, "https:") : url);

export async function GET(request: NextRequest) {
  try {
    const admin = db();
    const isAdmin = Boolean((await getCurrentUser())?.isAdmin);
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get("limit") || "100";
    const offset = searchParams.get("offset") || "0";
    const search = searchParams.get("search") || "";
    const categoryId = searchParams.get("category_id");
    const idsParam = searchParams.get("ids");

    let query = admin
      .from("products")
      .select("id, sku, title_zh, title_original, desc_zh, desc_original, retail_price_twd, wholesale_price_twd, cost_twd, status, created_at, product_images(url, sort), product_tag_map(tag_id, tags(id, name, slug, category, sort)), product_category_map(category_id)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(Number(offset), Number(offset) + Number(limit) - 1);

    if (!isAdmin) query = query.eq("status", "published");
    const visibleIds = await getVisibleProductIds();
    if (visibleIds) query = query.in("id", visibleIds);

    if (search) {
      query = query.or(`sku.ilike.%${search}%,title_zh.ilike.%${search}%,title_original.ilike.%${search}%`);
    }

    if (categoryId) {
      // 需要通過 product_category_map 表進行關聯查詢
      const { data: productIds } = await admin
        .from("product_category_map")
        .select("product_id")
        .eq("category_id", categoryId);

      if (productIds && productIds.length > 0) {
        const ids = productIds.map((p: any) => p.product_id);
        query = query.in("id", ids);
      } else {
        return NextResponse.json({ data: [], count: 0 });
      }
    }

    if (idsParam) {
      const ids = idsParam.split(",").map(id => id.trim()).filter(Boolean);
      if (ids.length > 0) {
        query = query.in("id", ids);
      }
    }

    const { data, error, count } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // 穩定取分類關聯：避免某些環境下 nested relation 取不到 product_category_map
    const productIds = (data || []).map((p: any) => Number(p.id)).filter((n: number) => Number.isInteger(n) && n > 0);
    const categoryIdMap = new Map<number, number[]>();
    if (productIds.length > 0) {
      const { data: categoryRows, error: categoryMapError } = await admin
        .from("product_category_map")
        .select("product_id, category_id")
        .in("product_id", productIds);
      if (categoryMapError) {
        return NextResponse.json({ error: categoryMapError.message }, { status: 400 });
      }
      for (const row of categoryRows || []) {
        const productId = Number((row as any).product_id);
        const categoryId = Number((row as any).category_id);
        if (!Number.isInteger(productId) || !Number.isInteger(categoryId) || categoryId <= 0) continue;
        const existing = categoryIdMap.get(productId) || [];
        existing.push(categoryId);
        categoryIdMap.set(productId, existing);
      }
    }

    // Process data to add cover_image_url and tags
    const processedData = (data || []).map((p: any) => {
      let coverImage = null;
      if (p.product_images && Array.isArray(p.product_images) && p.product_images.length > 0) {
        const sortedImages = p.product_images.sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));
        coverImage = ensureHttps(sortedImages[0].url);
      }

      // Extract tags from product_tag_map
      const tags = (p.product_tag_map || [])
        .filter((pt: any) => pt.tags)
        .map((pt: any) => pt.tags)
        .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

      return {
        ...p,
        cost_twd: isAdmin ? p.cost_twd : undefined, // 成本僅供後台使用
        cover_image_url: coverImage,
        tags: tags,
        category_ids: Array.from(
          new Set([
            ...((p.product_category_map || [])
              .map((pc: any) => Number(pc.category_id))
              .filter((n: number) => Number.isInteger(n) && n > 0)),
            ...(categoryIdMap.get(Number(p.id)) || []),
          ])
        ),
        product_images: undefined, // Remove raw images array
        product_tag_map: undefined, // Remove raw tag map
        product_category_map: undefined, // Remove raw category map
      };
    });

    return NextResponse.json({ data: processedData, count: count || 0 });
  } catch (err) {
    console.error("GET /api/products error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const body = await request.json();
    
    // Extract images from body if present
    // variants 存在 product_variants 表，不能直接寫進 products
    const { images, tag_ids, category_ids, variants, ...productData } = body;

    const { data, error } = await admin
      .from("products")
      .insert(productData)
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const newProduct = data[0];

    // Insert images if present
    if (images && Array.isArray(images) && images.length > 0) {
      const imageInserts = images.map((img: any) => ({
        product_id: newProduct.id,
        url: img.url,
        sort: img.sort || 0,
        is_product: img.is_product ?? true,
        is_description: img.is_description ?? false,
      }));

      const { error: imgError } = await admin
        .from("product_images")
        .insert(imageInserts);

      if (imgError) {
        console.error("Error inserting images:", imgError);
        // Continue anyway, product is created
      }
    }

    // Insert variants if present
    if (Array.isArray(variants) && variants.length > 0) {
      const variantInserts = variants.map((v: any) => ({
        product_id: newProduct.id,
        name: v.name,
        options: v.options,
        price: v.price,
        stock: v.stock,
        sku: v.sku,
      }));
      const { error: vErr } = await admin.from("product_variants").insert(variantInserts);
      if (vErr) {
        console.error("Error inserting variants:", vErr);
      }
    }

    // Insert tag relations if provided
    if (Array.isArray(tag_ids)) {
      const rows = tag_ids
        .map((tid: any) => Number(tid))
        .filter((n: number) => !Number.isNaN(n) && n > 0)
        .map((tid: number) => ({ product_id: newProduct.id, tag_id: tid }));

      if (rows.length > 0) {
        const { error: tErr } = await admin.from("product_tag_map").insert(rows);
        if (tErr) {
          console.error("Error inserting tag map:", tErr);
        }
      }
    }

    // Insert category relations if provided
    if (Array.isArray(category_ids)) {
      const rows = category_ids
        .map((cid: any) => Number(cid))
        .filter((n: number) => !Number.isNaN(n) && n > 0)
        .map((cid: number) => ({ product_id: newProduct.id, category_id: cid }));

      if (rows.length > 0) {
        const { error: cErr } = await admin.from("product_category_map").insert(rows);
        if (cErr) {
          console.error("Error inserting category map:", cErr);
        }
      }
    }

    return NextResponse.json(newProduct, { status: 201 });
  } catch (err) {
    console.error("POST /api/products error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
