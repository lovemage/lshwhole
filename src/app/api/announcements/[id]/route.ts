import { NextRequest, NextResponse } from "next/server";
import { denyNonAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

// GET: 獲取單個公告
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = db();
    const { id } = await params;
    const { data, error } = await admin
      .from("announcements")
      .select("*")
      .eq("id", id)
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/announcements/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// PUT: 更新公告
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const { id } = await params;
    const body = await request.json();
    const { title, content, is_active } = body;

    const { data, error } = await admin
      .from("announcements")
      .update({
        title,
        content,
        is_active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data[0]);
  } catch (err) {
    console.error("PUT /api/announcements/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// DELETE: 刪除公告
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
      .from("announcements")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/announcements/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
