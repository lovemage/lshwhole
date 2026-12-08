import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { denyNonAdmin } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const { data, error } = await admin
      .from("email_templates")
      .select("*")
      .order("id");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("GET email templates error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
