import { NextRequest, NextResponse } from "next/server";
import { createUser, denyNonAdmin, isValidEmail, isValidPassword, normalizeEmail, setPassword } from "@/lib/auth";
import { db, pool } from "@/lib/db";

const toPermissions = (value: unknown) =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

const serverError = (method: string, err: unknown) => {
  console.error(`${method} /api/admin/sub-accounts error:`, err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
};

const isSubAccount = async (userId: string) => {
  const { data, error } = await db().from("admin_sub_accounts").select("user_id").eq("user_id", userId).maybeSingle();
  return !error && Boolean(data);
};

export async function GET() {
  try {
    const denied = await denyNonAdmin();
    if (denied) return denied;

    const { rows } = await pool().query(
      `SELECT a.user_id, a.permissions, u.email, u.created_at, TRUE AS active,
              COALESCE(NULLIF(p.display_name, ''), 'Admin') AS name
         FROM admin_sub_accounts a
         JOIN users u ON u.id = a.user_id
         JOIN profiles p ON p.user_id = a.user_id
        ORDER BY a.created_at`
    );
    return NextResponse.json(rows);
  } catch (err) {
    return serverError("GET", err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const denied = await denyNonAdmin();
    if (denied) return denied;

    const body = await request.json();
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) return NextResponse.json({ error: "Email 格式不正確" }, { status: 400 });
    if (!isValidPassword(body.password)) return NextResponse.json({ error: "密碼至少 8 碼" }, { status: 400 });

    const permissions = toPermissions(body.permissions);
    const result = await createUser({
      email,
      password: body.password,
      displayName: typeof body.name === "string" ? body.name : "",
      adminPermissions: permissions,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true, user: { user_id: result.userId, permissions } });
  } catch (err) {
    return serverError("POST", err);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const denied = await denyNonAdmin();
    if (denied) return denied;

    const { user_id, permissions, password, name } = await request.json();
    if (!user_id) return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    if (!(await isSubAccount(user_id))) return NextResponse.json({ error: "找不到子帳號" }, { status: 404 });
    if (password && !isValidPassword(password)) {
      return NextResponse.json({ error: "密碼至少 8 碼" }, { status: 400 });
    }

    if (password) await setPassword(user_id, password);
    if (name) await db().from("profiles").update({ display_name: name }).eq("user_id", user_id);
    const { error } = await db()
      .from("admin_sub_accounts")
      .update({ permissions: toPermissions(permissions) })
      .eq("user_id", user_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError("PUT", err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const denied = await denyNonAdmin();
    if (denied) return denied;

    const userId = new URL(request.url).searchParams.get("user_id");
    if (!userId) return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    if (!(await isSubAccount(userId))) return NextResponse.json({ error: "找不到子帳號" }, { status: 404 });

    const { error } = await db().from("users").delete().eq("id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError("DELETE", err);
  }
}
