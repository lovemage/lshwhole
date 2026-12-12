import { db } from "@/lib/db";
import { decryptDosoPassword, encryptDosoPassword } from "@/lib/doso/credentialCrypto";

// 支付設定存在 system_settings（key = payment_settings）；綠界 HashKey / HashIV 以 AES-256-GCM 加密保存
const KEY = "payment_settings";

interface EncryptedSecret {
  password_encrypted: string;
  iv: string;
  tag: string;
}

interface StoredPaymentSettings {
  card_enabled?: boolean;
  ecpay_merchant_id?: string;
  ecpay_sandbox?: boolean;
  ecpay_hash_key?: EncryptedSecret | null;
  ecpay_hash_iv?: EncryptedSecret | null;
  updated_at?: string;
}

/** 後台顯示用：不含金鑰明文，只回傳是否已設定。 */
export interface AdminPaymentSettings {
  card_enabled: boolean;
  ecpay_merchant_id: string;
  ecpay_sandbox: boolean;
  has_ecpay_hash_key: boolean;
  has_ecpay_hash_iv: boolean;
  bank_account_info: string;
  card_checkout_implemented: boolean;
}

export interface PaymentSettingsInput {
  card_enabled?: unknown;
  ecpay_merchant_id?: unknown;
  ecpay_sandbox?: unknown;
  /** 空字串或未提供表示沿用原值 */
  ecpay_hash_key?: unknown;
  ecpay_hash_iv?: unknown;
  bank_account_info?: unknown;
}

const readStored = async (): Promise<StoredPaymentSettings> => {
  const { data, error } = await db()
    .from("system_settings")
    .select("value")
    .eq("key", KEY)
    .maybeSingle<{ value: StoredPaymentSettings }>();
  if (error) throw new Error(error.message);
  return data?.value && typeof data.value === "object" ? data.value : {};
};

const readBankAccount = async () => {
  const { data, error } = await db()
    .from("settings_business_info")
    .select("bank_account_text")
    .eq("id", true)
    .maybeSingle<{ bank_account_text: string | null }>();
  if (error) throw new Error(error.message);
  return data?.bank_account_text || "";
};

const toAdminView = (s: StoredPaymentSettings, bank: string): AdminPaymentSettings => ({
  card_enabled: Boolean(s.card_enabled),
  ecpay_merchant_id: s.ecpay_merchant_id || "",
  ecpay_sandbox: s.ecpay_sandbox !== false,
  has_ecpay_hash_key: Boolean(s.ecpay_hash_key),
  has_ecpay_hash_iv: Boolean(s.ecpay_hash_iv),
  bank_account_info: bank,
  card_checkout_implemented: CARD_CHECKOUT_IMPLEMENTED,
});

export const getAdminPaymentSettings = async () => toAdminView(await readStored(), await readBankAccount());

/** 綠界信用卡付款流程（建立交易、付款結果回傳）串接完成後改為 true。 */
export const CARD_CHECKOUT_IMPLEMENTED = false;

/** 信用卡支付是否對前台開放：需完成串接、管理員開啟，且綠界商店代號、HashKey、HashIV 皆已設定。 */
export const isCardPaymentEnabled = async () => {
  if (!CARD_CHECKOUT_IMPLEMENTED) return false;
  const s = await readStored();
  return Boolean(s.card_enabled && s.ecpay_merchant_id && s.ecpay_hash_key && s.ecpay_hash_iv);
};

/** 伺服器端串接綠界時使用。 */
export const getEcpayCredentials = async () => {
  const s = await readStored();
  if (!s.ecpay_merchant_id || !s.ecpay_hash_key || !s.ecpay_hash_iv) return null;
  return {
    merchantId: s.ecpay_merchant_id,
    hashKey: decryptDosoPassword(s.ecpay_hash_key),
    hashIv: decryptDosoPassword(s.ecpay_hash_iv),
    sandbox: s.ecpay_sandbox !== false,
  };
};

export class PaymentSettingsError extends Error {}

export const savePaymentSettings = async (input: PaymentSettingsInput) => {
  const current = await readStored();
  const next: StoredPaymentSettings = { ...current };

  if (input.ecpay_merchant_id !== undefined) {
    const id = typeof input.ecpay_merchant_id === "string" ? input.ecpay_merchant_id.trim() : "";
    if (id && !/^\d{1,10}$/.test(id)) throw new PaymentSettingsError("綠界商店代號應為數字");
    next.ecpay_merchant_id = id;
  }
  if (input.ecpay_sandbox !== undefined) next.ecpay_sandbox = Boolean(input.ecpay_sandbox);

  for (const field of ["ecpay_hash_key", "ecpay_hash_iv"] as const) {
    const raw = input[field];
    if (typeof raw !== "string" || !raw.trim()) continue;
    try {
      next[field] = encryptDosoPassword(raw.trim());
    } catch {
      throw new PaymentSettingsError("伺服器未設定加密金鑰（DOSO_CREDENTIALS_ENCRYPTION_KEY），無法保存綠界金鑰");
    }
  }

  if (input.card_enabled !== undefined) next.card_enabled = Boolean(input.card_enabled);
  if (next.card_enabled && !(next.ecpay_merchant_id && next.ecpay_hash_key && next.ecpay_hash_iv)) {
    throw new PaymentSettingsError("開啟信用卡支付前，請先填寫綠界商店代號、HashKey 與 HashIV");
  }
  next.updated_at = new Date().toISOString();

  const admin = db();
  const { error } = await admin
    .from("system_settings")
    .upsert({ key: KEY, value: next, updated_at: next.updated_at }, { onConflict: "key" });
  if (error) throw new Error(error.message);

  if (input.bank_account_info !== undefined) {
    const bank = typeof input.bank_account_info === "string" ? input.bank_account_info.trim() : "";
    const { error: bankError } = await admin
      .from("settings_business_info")
      .upsert({ id: true, bank_account_text: bank || null, updated_at: next.updated_at });
    if (bankError) throw new Error(bankError.message);
  }

  return getAdminPaymentSettings();
};
