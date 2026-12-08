import { NextRequest, NextResponse } from "next/server";
import { denyNonAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

// GET: 獲取所有活躍的公告
export async function GET(request: NextRequest) {
  try {
    const admin = db();
    const { data, error } = await admin
      .from("announcements")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/announcements error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST: 建立新公告（需要管理員權限）
export async function POST(request: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const body = await request.json();
    const { title, content } = body;

    if (!title || !content) {
      return NextResponse.json(
        { error: "Title and content are required" },
        { status: 400 }
      );
    }

    const { data, error } = await admin
      .from("announcements")
      .insert([
        {
          title,
          content,
          is_active: true,
          created_by_admin_id: null, // 可以從 JWT token 中提取
        },
      ])
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data[0], { status: 201 });
  } catch (err) {
    console.error("POST /api/announcements error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
