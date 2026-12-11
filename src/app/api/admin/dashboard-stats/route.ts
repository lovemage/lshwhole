import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { denyNonAdmin } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboardStats";

export async function GET() {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    return NextResponse.json(await getDashboardData(pool()));
  } catch (err) {
    console.error("GET /api/admin/dashboard-stats error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
