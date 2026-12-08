import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export type AdminAuthResult =
  | { ok: true; userId: string }
  | { ok: false; status: number; error: string };

export async function requireAdmin(_request: NextRequest): Promise<AdminAuthResult> {
  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, status: 401, error: "未登入" };
    if (!user.isAdmin) return { ok: false, status: 403, error: "無權限執行此操作" };
    return { ok: true, userId: user.id };
  } catch (err) {
    console.error("requireAdmin error:", err);
    return { ok: false, status: 500, error: "驗證失敗" };
  }
}
