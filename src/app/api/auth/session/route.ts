import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  try {
    return NextResponse.json({ user: await getCurrentUser() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/auth/session error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
