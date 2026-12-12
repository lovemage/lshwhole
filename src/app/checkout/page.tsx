"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSessionUser } from "@/lib/authClient";
import { useMemberPermissions } from "@/lib/memberPermissions";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { formatCvsAddress, profileRecipient, shippingMethodLabel } from "@/lib/shipping";
import RecipientFields, { EMPTY_RECIPIENT, RecipientValue, recipientError } from "@/components/RecipientFields";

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
  const [recipient, setRecipient] = useState<RecipientValue>(EMPTY_RECIPIENT);
  const shippingMethod = recipient.method;
  const cvsStore = recipient.cvsStore;
  const [domesticRates, setDomesticRates] = useState<Record<string, number>>({});
  const [bankAccountInfo, setBankAccountInfo] = useState("");

  // 會員權限
  const { loading: permissionsLoading, error: permissionsError, data: permissions } = useMemberPermissions();

  const [formData, setFormData] = useState({
    email: "",
    cardName: "",
    cardNumber: "",
    expiryDate: "",
    cvv: "",
  });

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
            // 自動填入會員的預設收件資訊；若剛從 7-11 地圖選好門市（同分頁返回），保留該門市
            setFormData((prev) => ({ ...prev, email: profileData.email || "" }));
            setRecipient((prev) => ({
              ...profileRecipient(profileData),
              ...(prev.cvsStore ? { method: "CVS" as const, cvsStore: prev.cvsStore } : {}),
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
      const message = recipientError(recipient);
      if (message) {
        setError(message);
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
      const recipientName = recipient.name.trim();
      const shippingAddress = shippingMethod === "CVS" && cvsStore ? formatCvsAddress(cvsStore) : recipient.address.trim();
      const message = recipientError(recipient);
      if (message) {
        setError(message);
        setStep("shipping");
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
          phone: recipient.phone,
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
                        已帶入您的預設收件資料。本次修改的收件資料會在下單後自動記錄，下次結帳不用再填寫。
                      </p>
                    )}
                  </div>
                  <RecipientFields
                    value={recipient}
                    onChange={(patch) => {
                      setRecipient((prev) => ({ ...prev, ...patch }));
                      setError(null);
                    }}
                    methodHints={{
                      CVS: domesticRates.rate_dom_cvs ? `國內運費 NT$${domesticRates.rate_dom_cvs} / 箱` : undefined,
                      HOME: homeRates.length ? `國內運費 NT$${Math.min(...homeRates)} 起 / 箱` : undefined,
                    }}
                  />
                  <p className="text-xs text-gray-500 -mt-2">
                    運費於商品抵達台灣後，依實際重量（國際運費）與箱數（國內運費）計算，另行通知支付。
                  </p>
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
                    <p><strong>收件人：</strong> {recipient.name}</p>
                    <p><strong>電子郵件：</strong> {formData.email}</p>
                    <p><strong>電話：</strong> {recipient.phone}</p>
                    <p><strong>物流方式：</strong> {shippingMethodLabel(shippingMethod)}</p>
                    <p>
                      <strong>{shippingMethod === "CVS" ? "取貨門市：" : "地址："}</strong>{" "}
                      {shippingMethod === "CVS" ? (cvsStore ? formatCvsAddress(cvsStore) : "尚未選擇") : recipient.address}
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
