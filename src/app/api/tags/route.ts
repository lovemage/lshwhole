import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { denyNonAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getVisibleProductIds } from "@/lib/productAccess";

export async function GET(request: NextRequest) {
  try {
    const admin = db();
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");

    let query = admin
      .from("tags")
      .select("*")
      .eq("active", true);

    if (category) {
      query = query.eq("category", category);
    }

    const { data, error } = await query.order("sort", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // 每個標籤的已上架商品數（依目前會員可瀏覽的國家計算），供前台品牌排序與顯示數量
    const visibleIds = await getVisibleProductIds();
    const { rows: countRows } = await pool().query(
      `SELECT m.tag_id, COUNT(DISTINCT m.product_id)::int AS n
         FROM product_tag_map m
         JOIN products p ON p.id = m.product_id AND p.status = 'published'
        WHERE ($1::bigint[] IS NULL OR m.product_id = ANY($1::bigint[]))
        GROUP BY m.tag_id`,
      [visibleIds]
    );
    const countByTag = new Map<number, number>(countRows.map((r) => [Number(r.tag_id), r.n]));

    return NextResponse.json(
      (data || []).map((t: any) => ({ ...t, product_count: countByTag.get(Number(t.id)) || 0 }))
    );
  } catch (err) {
    console.error("GET /api/tags error:", err);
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
    const { slug, name, sort, description, category } = body;

    if (!slug || !name) {
      return NextResponse.json(
        { error: "Missing required fields: slug, name" },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from("tags")
      .insert({
        slug: slug.toUpperCase(),
        name,
        sort: sort || 0,
        description: description || "",
        category: category || "A2", // Default to A2 (Product Attribute)
        active: true,
      })
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data[0], { status: 201 });
  } catch (err) {
    console.error("POST /api/tags error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
