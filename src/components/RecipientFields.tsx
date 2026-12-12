"use client";

import { CheckoutShippingMethod, CvsStore, shippingMethodLabel } from "@/lib/shipping";
import { useCvsStorePicker } from "@/lib/useCvsStorePicker";

export interface RecipientValue {
  name: string;
  phone: string;
  method: CheckoutShippingMethod;
  address: string;
  cvsStore: CvsStore | null;
}

export const EMPTY_RECIPIENT: RecipientValue = { name: "", phone: "", method: "CVS", address: "", cvsStore: null };

/** 前端預檢，與伺服器端 parseRecipient 規則一致；通過回傳 null。 */
export function recipientError(v: RecipientValue): string | null {
  const phone = v.phone.replace(/[\s-]/g, "");
  if (!v.name.trim()) return "請填寫收件人真實姓名";
  if (!/^\+?\d{8,15}$/.test(phone)) return "收件電話格式不正確";
  if (v.method === "CVS") {
    if (!v.cvsStore) return "請選擇 7-11 取貨門市";
    if (!/^09\d{8}$/.test(phone)) return "7-11 取貨請填寫手機號碼（09 開頭共 10 碼）";
  } else if (!v.address.trim()) {
    return "請填寫宅配收件地址";
  }
  return null;
}

interface Props {
  value: RecipientValue;
  onChange: (patch: Partial<RecipientValue>) => void;
  /** 輸入框樣式，配合所在頁面 */
  inputClassName?: string;
  /** 各收件方式下方的補充說明（例如運費） */
  methodHints?: Partial<Record<CheckoutShippingMethod, string>>;
  /** 同分頁開啟地圖前呼叫，用來暫存表單 */
  beforeSameTabMap?: () => void;
  /** 窄版面：所有欄位上下排列 */
  stacked?: boolean;
}

const DEFAULT_INPUT =
  "w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary";

const METHOD_DESC: Record<CheckoutShippingMethod, string> = {
  CVS: "寄到指定門市，到店簡訊通知",
  HOME: "郵局／黑貓／新竹貨運送到府",
};

export default function RecipientFields({
  value,
  onChange,
  inputClassName = DEFAULT_INPUT,
  methodHints,
  beforeSameTabMap,
  stacked = false,
}: Props) {
  const cols = stacked ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2";
  const openCvsMap = useCvsStorePicker((store) => onChange({ cvsStore: store, method: "CVS" }), beforeSameTabMap);

  return (
    <div className="space-y-5">
      <div className={`grid ${cols} gap-4`}>
        <label className="block">
          <span className="block text-sm font-medium text-gray-900 mb-1.5">
            收件人真實姓名 <span className="text-red-500">*</span>
          </span>
          <input
            type="text"
            value={value.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="例：王小明"
            autoComplete="name"
            maxLength={50}
            className={inputClassName}
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-gray-900 mb-1.5">
            收件電話 <span className="text-red-500">*</span>
          </span>
          <input
            type="tel"
            value={value.phone}
            onChange={(e) => onChange({ phone: e.target.value })}
            placeholder="0912345678"
            autoComplete="tel"
            inputMode="tel"
            maxLength={20}
            className={inputClassName}
          />
          {value.method === "CVS" && (
            <span className="block text-xs text-gray-500 mt-1">7-11 取貨需填手機，用於到店簡訊</span>
          )}
        </label>
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-gray-900 mb-1.5">
          收件方式 <span className="text-red-500">*</span>
        </legend>
        <div className={`grid ${cols} gap-3`}>
          {(["CVS", "HOME"] as const).map((method) => {
            const active = value.method === method;
            return (
              <button
                key={method}
                type="button"
                onClick={() => onChange({ method })}
                aria-pressed={active}
                className={`text-left px-4 py-3 rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                  active ? "bg-primary/10 border-primary text-gray-900" : "bg-white border-gray-300 text-gray-700 hover:border-gray-400"
                }`}
              >
                <span className={`block ${active ? "font-bold" : "font-medium"}`}>
                  {method === "CVS" ? "7-11 店到店" : shippingMethodLabel(method)}
                </span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {METHOD_DESC[method]}
                  {methodHints?.[method] && `・${methodHints[method]}`}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {value.method === "CVS" ? (
        <div>
          <span className="block text-sm font-medium text-gray-900 mb-1.5">
            取貨門市 <span className="text-red-500">*</span>
          </span>
          <div
            className={`flex flex-col gap-3 px-4 py-3 border border-gray-300 rounded-lg bg-white ${
              stacked ? "" : "sm:flex-row sm:items-center"
            }`}
          >
            <div className="flex-1 text-sm">
              {value.cvsStore ? (
                <>
                  <p className="font-semibold text-gray-900">
                    7-11 {value.cvsStore.name}門市{" "}
                    <span className="font-normal text-gray-500">（店號 {value.cvsStore.id}）</span>
                  </p>
                  {value.cvsStore.address && <p className="text-gray-600 mt-0.5">{value.cvsStore.address}</p>}
                </>
              ) : (
                <p className="text-gray-500">尚未選擇門市</p>
              )}
            </div>
            <button
              type="button"
              onClick={openCvsMap}
              className="shrink-0 px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-bold hover:bg-gray-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              {value.cvsStore ? "重新選擇門市" : "從地圖選擇門市"}
            </button>
          </div>
        </div>
      ) : (
        <label className="block">
          <span className="block text-sm font-medium text-gray-900 mb-1.5">
            宅配收件地址 <span className="text-red-500">*</span>
          </span>
          <textarea
            value={value.address}
            onChange={(e) => onChange({ address: e.target.value })}
            placeholder="請輸入完整地址（例如：台北市信義區信義路五段7號）"
            autoComplete="street-address"
            rows={3}
            maxLength={300}
            className={`${inputClassName} h-auto py-3 resize-none`}
          />
        </label>
      )}
    </div>
  );
}

/** 轉成 /api/profile PUT 的欄位格式。 */
export const recipientPayload = (v: RecipientValue) => ({
  display_name: v.name,
  phone: v.phone,
  shipping_method: v.method,
  delivery_address: v.address,
  cvs_store: v.method === "CVS" ? v.cvsStore : null,
});

/** 唯讀顯示預設收件資料。 */
export function RecipientSummary({ value }: { value: RecipientValue }) {
  return (
    <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-gray-500">收件人</dt>
      <dd className="text-gray-900">{value.name || "未設定"}</dd>
      <dt className="text-gray-500">收件電話</dt>
      <dd className="text-gray-900">{value.phone || "未設定"}</dd>
      <dt className="text-gray-500">收件方式</dt>
      <dd className="text-gray-900">{value.method === "CVS" ? "7-11 店到店" : shippingMethodLabel(value.method)}</dd>
      {value.method === "CVS" ? (
        <>
          <dt className="text-gray-500">取貨門市</dt>
          <dd className="text-gray-900">
            {value.cvsStore ? (
              <>
                7-11 {value.cvsStore.name}門市（店號 {value.cvsStore.id}）
                {value.cvsStore.address && <span className="block text-gray-500">{value.cvsStore.address}</span>}
              </>
            ) : (
              "未設定"
            )}
          </dd>
        </>
      ) : (
        <>
          <dt className="text-gray-500">宅配地址</dt>
          <dd className="text-gray-900 break-words">{value.address || "未設定"}</dd>
        </>
      )}
    </dl>
  );
}
