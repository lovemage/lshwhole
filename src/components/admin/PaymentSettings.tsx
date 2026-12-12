import { useEffect, useState } from "react";

interface Settings {
  card_enabled: boolean;
  ecpay_merchant_id: string;
  ecpay_sandbox: boolean;
  has_ecpay_hash_key: boolean;
  has_ecpay_hash_iv: boolean;
  bank_account_info: string;
  card_checkout_implemented: boolean;
}

const EMPTY: Settings = {
  card_enabled: false,
  ecpay_merchant_id: "",
  ecpay_sandbox: true,
  has_ecpay_hash_key: false,
  has_ecpay_hash_iv: false,
  bank_account_info: "",
  card_checkout_implemented: false,
};

const inputClass = "w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm";

export default function PaymentSettings() {
  const [settings, setSettings] = useState<Settings>(EMPTY);
  // 金鑰只寫不讀：留空代表沿用已保存的值
  const [hashKey, setHashKey] = useState("");
  const [hashIv, setHashIv] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/admin/payment-settings");
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.data) setSettings(json.data);
        else alert(json.error || "載入支付設定失敗");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/payment-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          card_enabled: settings.card_enabled,
          ecpay_merchant_id: settings.ecpay_merchant_id,
          ecpay_sandbox: settings.ecpay_sandbox,
          ecpay_hash_key: hashKey,
          ecpay_hash_iv: hashIv,
          bank_account_info: settings.bank_account_info,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || "儲存失敗");
        return;
      }
      setSettings(json.data);
      setHashKey("");
      setHashIv("");
      alert("支付設定已儲存");
    } catch {
      alert("儲存失敗");
    } finally {
      setLoading(false);
    }
  };

  const ecpayReady =
    Boolean(settings.ecpay_merchant_id) && (settings.has_ecpay_hash_key || !!hashKey) && (settings.has_ecpay_hash_iv || !!hashIv);

  return (
    <div className="py-6 max-w-2xl space-y-6">
      <div className="bg-card-light rounded-xl border border-border-light p-6 space-y-4">
        <h3 className="text-lg font-bold text-text-primary-light">匯款銀行帳號</h3>
        <p className="text-sm text-text-secondary-light">顯示於會員中心的儲值說明與結帳頁，會員依此帳號匯款儲值。</p>
        <textarea
          value={settings.bank_account_info}
          onChange={(e) => setSettings({ ...settings, bank_account_info: e.target.value })}
          rows={4}
          className={inputClass}
          placeholder={"銀行：範例銀行（代碼 000）123 分行\n戶名：範例國際有限公司\n帳號：01234567890123"}
        />
      </div>

      <div className="bg-card-light rounded-xl border border-border-light p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-text-primary-light">信用卡支付（綠界 ECPay）</h3>
            <p className="text-sm text-text-secondary-light mt-1">
              關閉時前台不顯示信用卡選項。開啟前需先填妥綠界商店代號、HashKey 與 HashIV。
            </p>
          </div>
          <label className="flex items-center gap-2 shrink-0 cursor-pointer select-none">
            <input
              type="checkbox"
              className="w-4 h-4"
              checked={settings.card_enabled}
              disabled={!ecpayReady && !settings.card_enabled}
              onChange={(e) => setSettings({ ...settings, card_enabled: e.target.checked })}
            />
            <span className={`text-sm ${settings.card_enabled ? "font-bold text-text-primary-light" : "text-text-secondary-light"}`}>
              {settings.card_enabled ? "已開啟" : "已關閉"}
            </span>
          </label>
        </div>

        {!settings.card_checkout_implemented && (
          <p className="text-sm bg-gray-50 rounded-lg px-4 py-3 text-text-primary-light">
            綠界金流尚未串接：可先填寫參數，串接完成後開啟才會在前台顯示信用卡選項。
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-text-primary-light mb-1">商店代號 (MerchantID)</label>
            <input
              type="text"
              inputMode="numeric"
              value={settings.ecpay_merchant_id}
              onChange={(e) => setSettings({ ...settings, ecpay_merchant_id: e.target.value })}
              className={inputClass}
              placeholder="例如 3002607"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-primary-light mb-1">環境</label>
            <select
              value={settings.ecpay_sandbox ? "sandbox" : "production"}
              onChange={(e) => setSettings({ ...settings, ecpay_sandbox: e.target.value === "sandbox" })}
              className={inputClass}
            >
              <option value="sandbox">測試環境（Sandbox）</option>
              <option value="production">正式環境</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-text-primary-light mb-1">HashKey</label>
            <input
              type="password"
              autoComplete="off"
              value={hashKey}
              onChange={(e) => setHashKey(e.target.value)}
              className={inputClass}
              placeholder={settings.has_ecpay_hash_key ? "已設定（留空則不變更）" : "尚未設定"}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-primary-light mb-1">HashIV</label>
            <input
              type="password"
              autoComplete="off"
              value={hashIv}
              onChange={(e) => setHashIv(e.target.value)}
              className={inputClass}
              placeholder={settings.has_ecpay_hash_iv ? "已設定（留空則不變更）" : "尚未設定"}
            />
          </div>
        </div>
        <p className="text-xs text-text-secondary-light">HashKey／HashIV 加密後保存，儲存後不會再顯示明文。</p>
      </div>

      <div className="flex justify-end">
        <button
          onClick={save}
          disabled={loading}
          className="px-6 py-2 bg-primary text-white rounded-lg font-bold hover:bg-primary/90 disabled:opacity-50"
        >
          {loading ? "處理中..." : "儲存設定"}
        </button>
      </div>
    </div>
  );
}
