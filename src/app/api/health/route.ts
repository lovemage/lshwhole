import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await pool().query("SELECT 1");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("GET /api/health error:", err);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
