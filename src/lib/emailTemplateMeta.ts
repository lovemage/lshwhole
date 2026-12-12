/** Email 模板的顯示名稱、分組與可用變數（後台編輯與儲存驗證共用）。 */

export type EmailTemplateGroup = "marketing" | "account" | "order" | "topup" | "member";

export interface EmailTemplateVariable {
  key: string;
  label: string;
  /** 預覽用範例值 */
  sample: string;
  /** 必填變數：缺少時信件無法正常運作，禁止儲存 */
  required?: boolean;
}

export interface EmailTemplateMeta {
  name: string;
  description: string;
  group: EmailTemplateGroup;
  variables: EmailTemplateVariable[];
}

export const EMAIL_TEMPLATE_GROUPS: { id: EmailTemplateGroup; label: string }[] = [
  { id: "marketing", label: "行銷推廣" },
  { id: "account", label: "帳號與安全" },
  { id: "order", label: "訂單通知" },
  { id: "topup", label: "儲值通知" },
  { id: "member", label: "會員升級" },
];

const v = (key: string, label: string, sample: string, required = false): EmailTemplateVariable => ({
  key,
  label,
  sample,
  required,
});

const NAME = v("name", "會員名稱", "王小明");

export const EMAIL_TEMPLATE_META: Record<string, EmailTemplateMeta> = {
  new_product_promo: {
    name: "新品上架促銷通知",
    description: "從此頁手動發送給所有會員。",
    group: "marketing",
    variables: [
      NAME,
      v(
        "product_list",
        "推廣商品清單（發送時依勾選商品產生）",
        "<ul><li>範例商品 A — NT$ 199</li><li>範例商品 B — NT$ 299</li></ul>",
        true
      ),
    ],
  },
  register_code: {
    name: "註冊驗證碼",
    description: "會員在註冊頁按「發送驗證碼」時寄出。",
    group: "account",
    variables: [v("code", "6 位數驗證碼", "123456", true), v("minutes", "有效分鐘數", "10")],
  },
  login_code: {
    name: "新裝置登入驗證碼",
    description: "會員在新的裝置或瀏覽器登入時寄出。",
    group: "account",
    variables: [v("code", "6 位數驗證碼", "123456", true), v("minutes", "有效分鐘數", "10")],
  },
  password_reset: {
    name: "重設密碼",
    description: "會員在「忘記密碼」申請時寄出。",
    group: "account",
    variables: [v("reset_link", "重設密碼連結", "https://lshwholesale.com/reset-password?token=EXAMPLE", true)],
  },
  order_created: {
    name: "訂單確認通知（下單後）",
    description: "會員完成下單時寄出。",
    group: "order",
    variables: [NAME, v("order_id", "訂單編號", "10023"), v("amount", "訂單金額", "3,280")],
  },
  order_arrived: {
    name: "商品抵達台灣通知",
    description: "後台將商品狀態改為抵台時寄出。",
    group: "order",
    variables: [NAME, v("order_id", "訂單編號", "10023")],
  },
  topup_success: {
    name: "儲值成功通知",
    description: "後台核准儲值申請時寄出。",
    group: "topup",
    variables: [NAME, v("amount", "儲值金額", "5,000"), v("balance", "目前餘額", "8,200")],
  },
  topup_failed: {
    name: "儲值失敗通知",
    description: "後台駁回儲值申請時寄出。",
    group: "topup",
    variables: [NAME, v("reason", "駁回原因", "匯款金額與申請金額不符")],
  },
  admin_topup_notification: {
    name: "管理員通知：會員儲值申請",
    description: "會員送出儲值申請時寄給管理員。",
    group: "topup",
    variables: [
      v("user_name", "會員名稱", "王小明"),
      v("user_email", "會員 Email", "member@example.com"),
      v("amount", "申請金額", "5,000"),
      v("bank_account", "匯款帳號後五碼", "12345"),
      v("request_time", "申請時間", "2026/12/12 15:30"),
    ],
  },
  upgrade_success: {
    name: "會員升級成功通知",
    description: "後台核准升級申請時寄出。",
    group: "member",
    variables: [NAME, v("level", "新會員等級", "批發會員")],
  },
  upgrade_failed: {
    name: "會員升級失敗通知",
    description: "後台駁回升級申請時寄出。",
    group: "member",
    variables: [NAME, v("level", "會員等級", "一般會員")],
  },
};

/** 以範例值填入變數（後台預覽用）。 */
export function fillTemplateSample(text: string, key: string): string {
  const meta = EMAIL_TEMPLATE_META[key];
  if (!meta) return text;
  return meta.variables.reduce((out, variable) => out.split(`{${variable.key}}`).join(variable.sample), text);
}

/** 回傳主旨＋內容中缺少的必填變數。 */
export function missingRequiredVariables(key: string, subject: string, body: string): string[] {
  const meta = EMAIL_TEMPLATE_META[key];
  if (!meta) return [];
  const text = `${subject}\n${body}`;
  return meta.variables.filter((x) => x.required && !text.includes(`{${x.key}}`)).map((x) => `{${x.key}}`);
}
