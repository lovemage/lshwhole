"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSessionUser } from "@/lib/authClient";
import { useMemberPermissions } from "@/lib/memberPermissions";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import {
  buildCvsMapUrl,
  CVS_MESSAGE_TYPE,
  CVS_SAME_TAB_KEY,
  CVS_STORE_STORAGE_KEY,
  CheckoutShippingMethod,
  CvsStore,
  formatCvsAddress,
  parseCvsStore,
  shippingMethodLabel,
} from "@/lib/shipping";

interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
  origin: string;
  variantId?: string;
  variantName?: string;
}

const CART_STORAGE_KEY = "lsx_cart";

const loadCartFromStorage = (): CartItem[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // 舊版曾把圖片物件 { url } 存進購物車，讀取時轉回網址
    return parsed.map((item) => ({
      ...item,
      image: typeof item?.image === "string" ? item.image : item?.image?.url || "",
    }));
  } catch {
    return [];
  }
};

export default function CheckoutPage() {
  const router = useRouter();
  const [step, setStep] = useState<"shipping" | "payment" | "review">("shipping");
  const [paymentMethod, setPaymentMethod] = useState<"wallet" | "card">("wallet");
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<{ email: string | null } | null>(null);
  const [shippingMethod, setShippingMethod] = useState<CheckoutShippingMethod>("HOME");
  const [cvsStore, setCvsStore] = useState<CvsStore | null>(null);
  const [domesticRates, setDomesticRates] = useState<Record<string, number>>({});
  const [bankAccountInfo, setBankAccountInfo] = useState("");

  // 會員權限
  const { loading: permissionsLoading, error: permissionsError, data: permissions } = useMemberPermissions();

  const [formData, setFormData] = useState({
    firstName: "", // 收件人姓名
    email: "",
    phone: "",
    address: "",
    cardName: "",
    cardNumber: "",
    expiryDate: "",
    cvv: "",
  });

  // 7-11 電子地圖選完門市：新視窗以 postMessage 回傳，或暫存在 localStorage（同分頁／opener 被清掉時）
  useEffect(() => {
    const applyStore = (raw: unknown) => {
      const store = parseCvsStore(raw as CvsStore);
      if (!store) return;
      setCvsStore(store);
      setShippingMethod("CVS");
    };
    const takeStored = () => {
      try {
        const raw = window.localStorage.getItem(CVS_STORE_STORAGE_KEY);
        if (!raw) return;
        window.localStorage.removeItem(CVS_STORE_STORAGE_KEY);
        applyStore(JSON.parse(raw));
      } catch {
        // ignore
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === CVS_MESSAGE_TYPE) applyStore(e.data.store);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CVS_STORE_STORAGE_KEY && e.newValue) takeStored();
    };
    takeStored();
    window.addEventListener("message", onMessage);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    fetch("/api/upgrade-settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setBankAccountInfo(j?.data?.bank_account_info || ""))
      .catch(() => {});
  }, []);

  // 信用卡未開放時改回錢包支付
  useEffect(() => {
    if (permissions && !permissions.permissions.can_use_credit_card && paymentMethod === "card") setPaymentMethod("wallet");
  }, [permissions, paymentMethod]);

  useEffect(() => {
    fetch("/api/shipping-rates")
      .then((r) => (r.ok ? r.json() : {}))
      .then((rates) => setDomesticRates(rates || {}))
      .catch(() => {});
  }, []);

  const openCvsMap = () => {
    const mapUrl = buildCvsMapUrl(`${window.location.origin}/api/cvs-map/callback`);
    const popup = window.open(mapUrl, "lsx_cvs_map", "width=1000,height=720");
    if (!popup) {
      // 瀏覽器擋彈出視窗：改在同分頁開啟，選完後導回結帳頁
      window.sessionStorage.setItem(CVS_SAME_TAB_KEY, "1");
      window.location.href = mapUrl;
    }
  };

  useEffect(() => {
    const items = loadCartFromStorage();
    setCartItems(items);

    (async () => {
      try {
        const user = await getSessionUser();
        if (user) {
          setCurrentUser({ email: user.email ?? null });

          // 載入會員資料（錢包餘額、收件資訊）
          const profileResponse = await fetch("/api/profile");

          if (profileResponse.ok) {
            const profileData = await profileResponse.json();
            setWalletBalance(profileData.balance_twd ?? 0);
            // 自動填入會員的收件資訊
            setFormData((prev) => ({
              ...prev,
              firstName: profileData.display_name || "",
              email: profileData.email || "",
              phone: profileData.phone || "",
              address: profileData.delivery_address || "",
            }));
          }
        } else {
          setCurrentUser(null);
          setWalletBalance(null);
        }
      } catch (e) {
        console.error("載入登入狀態失敗", e);
      }
    })();
  }, []);

  const subtotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  // 運費於商品抵台後依重量與物流方式另計，下單時只扣商品金額
  const total = Math.floor(subtotal);
  const homeRates = [domesticRates.rate_dom_post, domesticRates.rate_dom_blackcat, domesticRates.rate_dom_hsinchu].filter(
    (r): r is number => typeof r === "number" && r > 0
  );
  const domesticRateText =
    shippingMethod === "CVS"
      ? domesticRates.rate_dom_cvs
        ? `NT$${domesticRates.rate_dom_cvs} / 箱`
        : ""
      : homeRates.length
        ? `NT$${Math.min(...homeRates)} 起 / 箱`
        : "";

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (step === "shipping") {
      if (shippingMethod === "CVS" && !cvsStore) {
        setError("請先選擇 7-11 取貨門市");
        return;
      }
      setStep("payment");
    } else if (step === "payment") {
      setStep("review");
    } else {
      // 提交訂單
      if (paymentMethod === "wallet") {
        await handleWalletPayment();
      } else {
        // 信用卡支付（暫未實作）
        alert("信用卡支付功能尚未實作");
      }
    }
  };

  const handleWalletPayment = async () => {
    if (!currentUser) {
      setError("請先登入");
      return;
    }

    // 檢查會員權限
    if (!permissions?.permissions.can_use_wallet) {
      setError("您的會員等級無法使用錢包支付，請升級會員");
      return;
    }

    if (walletBalance === null || walletBalance < total) {
      setError(`錢包餘額不足，需要 NT$${total}，目前餘額 NT$${walletBalance || 0}`);
      return;
    }

    setIsSubmitting(true);

    try {
      const user = await getSessionUser();
      if (!user) {
        setError("請先登入");
        return;
      }

      // 驗證收件資訊
      const recipientName = formData.firstName.trim();
      const shippingAddress = shippingMethod === "CVS" && cvsStore ? formatCvsAddress(cvsStore) : formData.address.trim();

      if (shippingMethod === "CVS" && !cvsStore) {
        setError("請先選擇 7-11 取貨門市");
        setIsSubmitting(false);
        return;
      }

      if (!recipientName || !formData.phone || !shippingAddress) {
        setError("請填寫完整的收件資訊");
        setIsSubmitting(false);
        return;
      }

      // 準備訂單項目
      const items = cartItems.map((item) => ({
        product_id: parseInt(item.id),
        qty: item.quantity,
        variant_id: item.variantId ? parseInt(item.variantId) : null,
      }));

      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          items,
          recipient_name: recipientName,
          shipping_address: shippingAddress,
          phone: formData.phone,
          shipping_method: shippingMethod,
          cvs_store: shippingMethod === "CVS" ? cvsStore : null,
          note: "",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "訂單創建失敗");
        return;
      }

      // 清空購物車
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(CART_STORAGE_KEY);
      }

      // 跳轉到訂單成功頁面
      alert(`訂單創建成功！訂單編號：${result.order_id}\n新餘額：NT$${result.new_balance}`);
      router.push("/");
    } catch (err) {
      console.error("提交訂單失敗", err);
      setError("提交訂單失敗，請稍後再試");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ backgroundColor: "#f8f8f5" }} className="relative flex h-auto min-h-screen w-full flex-col overflow-x-hidden">
      <Header />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto py-8 lg:py-12 px-4 sm:px-6">
        <div className="flex flex-col lg:flex-row gap-12 lg:gap-16">
          {/* Main Content */}
          <div className="w-full lg:w-3/5 xl:w-2/3 space-y-8">
            {/* Breadcrumbs */}
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Link href="/cart" className="text-gray-600 hover:text-primary text-sm font-medium leading-normal transition-colors">購物車</Link>
                <span className="text-gray-600 text-sm font-medium leading-normal">/</span>
                <span className="text-gray-900 text-sm font-medium leading-normal">結帳</span>
              </div>
              <h1 className="text-4xl font-black text-gray-900 leading-tight tracking-[-0.033em]">結帳</h1>
            </div>

            {/* Step Tabs */}
            <div className="flex gap-2 bg-gray-100 p-1 rounded-xl">
              {["shipping", "payment", "review"].map((s, i) => (
                <button
                  key={s}
                  onClick={() => setStep(s as any)}
                  className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                    step === s
                      ? "bg-white text-primary shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {i + 1}. {s === "shipping" ? "運送" : s === "payment" ? "支付" : "確認"}
                </button>
              ))}
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Shipping Step */}
              {step === "shipping" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900">運送資訊</h2>
                    {currentUser && (
                      <p className="text-sm text-gray-600 mt-2">
                        已自動載入您的預設收件資訊，您可以在此修改本次訂單的收件資訊。
                        如需更新預設資訊，請前往 <Link href="/profile" className="text-primary hover:underline">個人資料頁面</Link>。
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      收件人姓名 <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      name="firstName"
                      value={formData.firstName}
                      onChange={handleInputChange}
                      placeholder="請輸入收件人姓名"
                      required
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        電子郵件 <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="email"
                        name="email"
                        value={formData.email}
                        onChange={handleInputChange}
                        placeholder="example@email.com"
                        required
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        電話 <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleInputChange}
                        placeholder="0912345678"
                        required
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      物流方式 <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(["CVS", "HOME"] as const).map((method) => {
                        const rate =
                          method === "CVS"
                            ? domesticRates.rate_dom_cvs
                              ? `NT$${domesticRates.rate_dom_cvs} / 箱`
                              : ""
                            : homeRates.length
                              ? `NT$${Math.min(...homeRates)} 起 / 箱`
                              : "";
                        const active = shippingMethod === method;
                        return (
                          <button
                            key={method}
                            type="button"
                            onClick={() => {
                              setShippingMethod(method);
                              setError(null);
                            }}
                            aria-pressed={active}
                            className={`text-left px-4 py-3 rounded-lg border transition-colors ${
                              active ? "bg-primary/10 border-primary text-gray-900" : "bg-white border-gray-300 text-gray-700 hover:border-gray-400"
                            }`}
                          >
                            <span className={`block ${active ? "font-bold" : "font-medium"}`}>{shippingMethodLabel(method)}</span>
                            <span className="block text-xs text-gray-500 mt-0.5">
                              {method === "CVS" ? "至 7-11 門市取貨" : "郵局／黑貓／新竹貨運，由我們安排"}
                              {rate && `・國內運費 ${rate}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-gray-500 mt-2">
                      運費於商品抵達台灣後，依實際重量（國際運費）與箱數（國內運費）計算，另行通知支付。
                    </p>
                  </div>

                  {shippingMethod === "CVS" ? (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        取貨門市 <span className="text-red-500">*</span>
                      </label>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 border border-gray-300 rounded-lg bg-white">
                        <div className="flex-1 text-sm">
                          {cvsStore ? (
                            <>
                              <p className="font-semibold text-gray-900">
                                7-11 {cvsStore.name}門市 <span className="font-normal text-gray-500">（店號 {cvsStore.id}）</span>
                              </p>
                              {cvsStore.address && <p className="text-gray-600 mt-0.5">{cvsStore.address}</p>}
                            </>
                          ) : (
                            <p className="text-gray-500">尚未選擇門市</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={openCvsMap}
                          className="shrink-0 px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-bold hover:bg-gray-700 transition-colors"
                        >
                          {cvsStore ? "重新選擇門市" : "從地圖選擇門市"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        收件地址 <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        name="address"
                        value={formData.address}
                        onChange={handleInputChange}
                        placeholder="請輸入完整的收件地址（例如：台北市信義區信義路五段7號）"
                        required
                        rows={3}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Payment Step */}
              {step === "payment" && (
                <div className="space-y-6">
                  <h2 className="text-2xl font-bold text-gray-900">支付資訊</h2>

                  {/* 支付方式選擇 */}
                  <div className="space-y-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">選擇支付方式</label>

                    {/* 錢包支付 */}
                    {permissions?.permissions.can_use_wallet ? (
                      <div
                        onClick={() => setPaymentMethod("wallet")}
                        className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
                          paymentMethod === "wallet"
                            ? "border-primary bg-primary/5"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="paymentMethod"
                              checked={paymentMethod === "wallet"}
                              onChange={() => setPaymentMethod("wallet")}
                              className="w-4 h-4 text-primary"
                            />
                            <div>
                              <p className="font-semibold text-gray-900">錢包支付</p>
                              <p className="text-sm text-gray-600">
                                {currentUser ? (
                                  walletBalance !== null ? (
                                    <>
                                      目前餘額：NT${walletBalance}
                                      {walletBalance < total && (
                                        <span className="text-red-600 ml-2">（餘額不足）</span>
                                      )}
                                    </>
                                  ) : (
                                    "載入中..."
                                  )
                                ) : (
                                  "請先登入"
                                )}
                              </p>
                            </div>
                          </div>
                          <span className="text-2xl">💰</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 border-2 rounded-lg border-gray-200 bg-gray-50 opacity-50 cursor-not-allowed">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="paymentMethod"
                              disabled
                              className="w-4 h-4 text-gray-400"
                            />
                            <div>
                              <p className="font-semibold text-gray-500">錢包支付</p>
                              <p className="text-sm text-gray-500">升級會員後可用</p>
                            </div>
                          </div>
                          <span className="text-2xl opacity-50">💰</span>
                        </div>
                      </div>
                    )}

                    {permissions?.permissions.can_use_wallet && walletBalance !== null && walletBalance < total && (
                      <div className="p-4 rounded-lg bg-gray-50 text-sm text-gray-700 space-y-2">
                        <p className="font-semibold text-gray-900">錢包餘額不足，請先匯款儲值</p>
                        {bankAccountInfo && <pre className="whitespace-pre-wrap font-sans">{bankAccountInfo}</pre>}
                        <p>
                          匯款後請至 <Link href="/member" className="text-primary hover:underline">會員中心</Link> 提交儲值申請，審核通過後即可完成結帳。
                        </p>
                      </div>
                    )}

                    {/* 信用卡支付：需管理員於後台「支付設定」開啟 */}
                    {permissions?.permissions.can_use_credit_card && (
                      <div
                        onClick={() => setPaymentMethod("card")}
                        className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
                          paymentMethod === "card"
                            ? "border-primary bg-primary/5"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="paymentMethod"
                              checked={paymentMethod === "card"}
                              onChange={() => setPaymentMethod("card")}
                              className="w-4 h-4 text-primary"
                            />
                            <div>
                              <p className="font-semibold text-gray-900">信用卡支付</p>
                              <p className="text-sm text-gray-600">Visa、Mastercard、JCB</p>
                            </div>
                          </div>
                          <span className="text-2xl">💳</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 信用卡表單（僅在選擇信用卡時顯示） */}
                  {paymentMethod === "card" && (
                    <div className="space-y-4 pt-4 border-t border-gray-200">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">持卡人姓名</label>
                        <input
                          type="text"
                          name="cardName"
                          value={formData.cardName}
                          onChange={handleInputChange}
                          placeholder="張三"
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">卡號</label>
                        <input
                          type="text"
                          name="cardNumber"
                          value={formData.cardNumber}
                          onChange={handleInputChange}
                          placeholder="1234 5678 9012 3456"
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">有效期</label>
                          <input
                            type="text"
                            name="expiryDate"
                            value={formData.expiryDate}
                            onChange={handleInputChange}
                            placeholder="MM/YY"
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">CVV</label>
                          <input
                            type="text"
                            name="cvv"
                            value={formData.cvv}
                            onChange={handleInputChange}
                            placeholder="123"
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Review Step */}
              {step === "review" && (
                <div className="space-y-6">
                  <h2 className="text-2xl font-bold text-gray-900">訂單確認</h2>

                  {/* 購物車項目 */}
                  <div className="bg-gray-50 p-4 rounded-lg space-y-3">
                    <h3 className="font-semibold text-gray-900 mb-2">訂單項目</h3>
                    {cartItems.map((item) => (
                      <div key={item.id + (item.variantId || "")} className="flex justify-between text-sm">
                        <span>
                          {item.name} {item.variantName ? `(${item.variantName})` : ""} x {item.quantity}
                        </span>
                        <span>NT${Math.floor(item.price * item.quantity)}</span>
                      </div>
                    ))}
                  </div>

                  {/* 配送資訊 */}
                  <div className="bg-gray-50 p-4 rounded-lg space-y-2">
                    <h3 className="font-semibold text-gray-900 mb-2">配送資訊</h3>
                    <p><strong>收件人：</strong> {formData.firstName}</p>
                    <p><strong>電子郵件：</strong> {formData.email}</p>
                    <p><strong>電話：</strong> {formData.phone}</p>
                    <p><strong>物流方式：</strong> {shippingMethodLabel(shippingMethod)}</p>
                    <p>
                      <strong>{shippingMethod === "CVS" ? "取貨門市：" : "地址："}</strong>{" "}
                      {shippingMethod === "CVS" ? (cvsStore ? formatCvsAddress(cvsStore) : "尚未選擇") : formData.address}
                    </p>
                  </div>

                  {/* 支付方式 */}
                  <div className="bg-gray-50 p-4 rounded-lg">
                    <h3 className="font-semibold text-gray-900 mb-2">支付方式</h3>
                    <p>{paymentMethod === "wallet" ? "💰 錢包支付" : "💳 信用卡支付"}</p>
                  </div>
                </div>
              )}

              {/* 錯誤提示 */}
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
                  {error}
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="flex gap-4">
                {step !== "shipping" && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(step === "payment" ? "shipping" : "payment");
                    }}
                    disabled={isSubmitting}
                    className="flex-1 bg-gray-200 text-gray-800 font-bold py-3 px-4 rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    上一步
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting || (step === "review" && paymentMethod === "wallet" && (walletBalance === null || walletBalance < total))}
                  className="flex-1 bg-primary text-white font-bold py-3 px-4 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? "處理中..." : step === "review" ? "確認訂單" : "下一步"}
                </button>
              </div>
            </form>
          </div>

          {/* Order Summary Sidebar */}
          <div className="w-full lg:w-2/5 xl:w-1/3">
            <div className="bg-white rounded-xl border border-gray-200 p-6 h-fit sticky top-20">
              <h2 className="text-xl font-bold text-gray-900 mb-6">訂單摘要</h2>

              <div className="space-y-4 mb-6 pb-6 border-b border-gray-200">
                <div className="flex justify-between text-gray-600">
                  <span>小計</span>
                  <span>NT${Math.floor(subtotal)}</span>
                </div>
                <div className="flex justify-between gap-4 text-gray-600">
                  <span>運費</span>
                  <span className="text-right text-sm">抵台後另計</span>
                </div>
                <div className="flex justify-between gap-4 text-gray-600">
                  <span>物流方式</span>
                  <span className="text-right text-sm">
                    {shippingMethodLabel(shippingMethod)}
                    {domesticRateText && <span className="block text-xs text-gray-500">國內運費 {domesticRateText}</span>}
                  </span>
                </div>
              </div>

              <div className="flex justify-between text-lg font-bold text-gray-900 mb-2">
                <span>本次應付（商品）</span>
                <span>NT${Math.floor(total)}</span>
              </div>
              <p className="text-xs text-gray-500 mb-6">運費待商品抵台後通知，再於會員中心「我的訂單」支付。</p>

              <Link href="/cart" className="text-primary hover:text-primary/80 text-sm font-medium transition-colors">
                ← 返回購物車
              </Link>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
