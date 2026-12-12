import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { denyNonAdmin } from "@/lib/auth";
import { missingRequiredVariables } from "@/lib/emailTemplateMeta";

const MAX_SUBJECT = 200;
const MAX_BODY = 200_000;

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await denyNonAdmin();
  if (denied) return denied;

  try {
    const admin = db();
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
    const html = typeof body?.body === "string" ? body.body : "";

    if (!subject || subject.length > MAX_SUBJECT) {
      return NextResponse.json({ error: `郵件主旨不可空白，且不超過 ${MAX_SUBJECT} 字` }, { status: 400 });
    }
    if (!html.trim() || html.length > MAX_BODY) {
      return NextResponse.json({ error: "郵件內容不可空白" }, { status: 400 });
    }

    const { data: current, error: findError } = await admin
      .from("email_templates")
      .select("key")
      .eq("id", id)
      .single();
    if (findError || !current) {
      return NextResponse.json({ error: "找不到此模板" }, { status: 404 });
    }

    // 驗證碼、重設連結等必填變數被刪掉時，信件會失去作用
    const missing = missingRequiredVariables(current.key, subject, html);
    if (missing.length) {
      return NextResponse.json({ error: `內容必須包含變數 ${missing.join("、")}` }, { status: 400 });
    }

    const { data, error } = await admin
      .from("email_templates")
      .update({
        subject,
        body: html,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("PUT email template error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
