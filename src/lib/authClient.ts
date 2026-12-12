"use client";

/** 瀏覽器端登入狀態。Session 在 httpOnly cookie 內，同源 fetch 會自動帶上，不需要 Authorization header。 */

export interface SessionUser {
  id: string;
  email: string;
  isAdmin: boolean;
}

let inflight: Promise<SessionUser | null> | null = null;

export function getSessionUser(): Promise<SessionUser | null> {
  // 同一時間多個元件查詢時共用一次請求
  inflight ??= fetch("/api/auth/session", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`取得登入狀態失敗 (${res.status})`);
      return ((await res.json()).user as SessionUser | null) ?? null;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function signOut(): Promise<void> {
  const res = await fetch("/api/auth/logout", { method: "POST" });
  if (!res.ok) throw new Error("登出失敗");
}

type AuthAction =
  | "login"
  | "login/verify"
  | "login/resend"
  | "register"
  | "register/send-code"
  | "forgot-password"
  | "reset-password";

/** 送出認證表單；回傳錯誤訊息（成功為 null）與回應內容。 */
export async function postAuthResult(
  action: AuthAction,
  payload: Record<string, unknown> = {}
): Promise<{ error: string | null; data: Record<string, unknown> | null }> {
  const res = await fetch(`/api/auth/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (res.ok) return { error: null, data };
  return { error: data?.error || "連線失敗，請稍後重試", data };
}

/** 送出認證表單；成功回傳 null，失敗回傳錯誤訊息。 */
export async function postAuth(action: AuthAction, payload: Record<string, unknown> = {}): Promise<string | null> {
  return (await postAuthResult(action, payload)).error;
}
