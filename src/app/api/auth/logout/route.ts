import { NextResponse } from "next/server";
import { endSession } from "@/lib/auth";

export async function POST() {
  try {
    await endSession();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("POST /api/auth/logout error:", err);
    return NextResponse.json({ error: "登出失敗" }, { status: 500 });
  }
}
