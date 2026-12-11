"use client";

import { useEffect, useState } from "react";
import CategoryIcon, { isImageIcon } from "@/components/CategoryIcon";
import { FLAG_GROUPS, ICON_GROUPS, type IconGroup } from "@/components/iconCatalog";

interface IconPickerProps {
  value?: string;
  onChange: (icon: string) => void;
  onClose: () => void;
}

const TABS = [
  { id: "flags", label: "國旗", groups: FLAG_GROUPS },
  { id: "icons", label: "圖標", groups: ICON_GROUPS },
] as const;

type TabId = (typeof TABS)[number]["id"] | "custom";

const CUSTOM_ICON_SIZE = 256;
const CUSTOM_ICON_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** 圖標顯示尺寸很小，上傳前先縮到 256px 以內並保留透明背景；SVG 是向量圖，維持原檔。 */
async function shrinkIcon(file: File): Promise<Blob> {
  if (file.type === "image/svg+xml") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, CUSTOM_ICON_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("圖片轉換失敗"))), "image/png")
  );
}

const countIcons = (groups: IconGroup[]) => groups.reduce((sum, g) => sum + g.icons.length, 0);

const findLabel = (value: string) =>
  isImageIcon(value) ? "自訂圖標" : [...FLAG_GROUPS, ...ICON_GROUPS].flatMap((g) => g.icons).find((i) => i.value === value)?.label ?? value;

export default function IconPicker({ value, onChange, onClose }: IconPickerProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedIcon, setSelectedIcon] = useState(value || "");
  const [activeTab, setActiveTab] = useState<TabId>(
    isImageIcon(value) ? "custom" : value && /^[a-z0-9_]+$/.test(value) ? "icons" : "flags"
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [activeGroup, setActiveGroup] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const tab = TABS.find((t) => t.id === activeTab);
  const keyword = searchTerm.trim().toLowerCase();

  // 搜尋時跨所有分組；可用中文名稱、分組名稱或英文名稱
  const visibleGroups = (tab?.groups ?? [])
    .filter((g) => keyword || !activeGroup || g.title === activeGroup)
    .map((g) => ({
      ...g,
      icons:
        !keyword || g.title.includes(keyword)
          ? g.icons
          : g.icons.filter((i) => i.label.toLowerCase().includes(keyword) || i.value.replace(/_/g, " ").includes(keyword.replace(/_/g, " "))),
    }))
    .filter((g) => g.icons.length > 0);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadError("");
    if (!CUSTOM_ICON_TYPES.includes(file.type)) {
      setUploadError("不支援這個檔案格式，請改用 PNG、JPG、WebP 或 SVG。");
      return;
    }
    setUploading(true);
    try {
      let icon: Blob;
      try {
        icon = await shrinkIcon(file);
      } catch {
        setUploadError("無法讀取這張圖片，請換一個檔案。");
        return;
      }
      const formData = new FormData();
      formData.append("file", icon, icon === file ? file.name : "icon.png");
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.url) {
        setUploadError(`上傳失敗：${result?.error || `HTTP ${res.status}`}，請再試一次。`);
        return;
      }
      setSelectedIcon(result.url);
    } catch {
      setUploadError("上傳失敗，請檢查網路後再試一次。");
    } finally {
      setUploading(false);
    }
  };

  const submit = (icon: string) => {
    onChange(icon);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="選擇圖標"
        className="bg-white rounded-xl shadow-xl w-full max-w-3xl h-[85vh] flex flex-col"
      >
        <div className="p-4 sm:p-6 border-b border-gray-200 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-gray-900">選擇圖標</h3>
            <button type="button" onClick={onClose} aria-label="關閉" className="text-gray-500 hover:text-gray-800 transition-colors">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
            {[...TABS.map((t) => ({ id: t.id as TabId, label: `${t.label}（${countIcons(t.groups)}）` })), { id: "custom" as TabId, label: "自訂" }].map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={activeTab === t.id}
                onClick={() => {
                  setActiveTab(t.id);
                  setActiveGroup("");
                }}
                className={`flex-1 whitespace-nowrap px-1 sm:px-4 py-2 rounded-md text-sm transition-colors ${
                  activeTab === t.id ? "bg-white text-gray-900 font-bold shadow-sm" : "text-gray-600 font-medium hover:text-gray-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab && (
            <input
              type="search"
              autoFocus
              aria-label={`搜尋${tab.label}`}
              placeholder={activeTab === "flags" ? "搜尋國家，例如：日本" : "搜尋圖標，例如：杯、寵物、coffee"}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg placeholder:text-gray-500 focus:ring-2 focus:ring-primary focus:border-transparent"
            />
          )}

          {activeTab === "icons" && !keyword && (
            <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {["", ...ICON_GROUPS.map((g) => g.title)].map((title) => (
                <button
                  key={title || "all"}
                  type="button"
                  aria-pressed={activeGroup === title}
                  onClick={() => setActiveGroup(title)}
                  className={`shrink-0 px-3 py-1 rounded-md text-sm transition-colors ${
                    activeGroup === title ? "bg-primary text-gray-900 font-bold" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  {title || "全部"}
                </button>
              ))}
            </div>
          )}
        </div>

        <div key={`${activeTab}-${activeGroup}`} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6">
          {activeTab === "custom" && (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-gray-200 bg-gray-50">
                {isImageIcon(selectedIcon) ? (
                  <img src={selectedIcon} alt="自訂圖標預覽" className="h-24 w-24 object-contain" />
                ) : (
                  <span className="text-sm text-gray-600">尚未上傳</span>
                )}
              </div>
              <label
                className={`rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-900 transition-colors focus-within:ring-2 focus-within:ring-primary ${
                  uploading ? "cursor-wait opacity-60" : "cursor-pointer hover:bg-gray-50"
                }`}
              >
                {uploading ? "上傳中…" : isImageIcon(selectedIcon) ? "更換圖片" : "上傳圖片"}
                <input
                  type="file"
                  accept={CUSTOM_ICON_TYPES.join(",")}
                  disabled={uploading}
                  className="sr-only"
                  onChange={(e) => {
                    handleUpload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <p className="text-sm text-gray-600">支援 PNG、JPG、WebP、SVG，建議使用正方形、透明背景的圖片。</p>
              {uploadError && <p role="alert" className="text-sm text-red-700">{uploadError}</p>}
            </div>
          )}

          {visibleGroups.map((g) => (
            <section key={g.title}>
              {activeTab === "icons" && <h4 className="text-sm font-bold text-gray-900 mb-2">{g.title}</h4>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2">
                {g.icons.map((icon) => (
                  <button
                    key={icon.value}
                    type="button"
                    aria-pressed={selectedIcon === icon.value}
                    title={icon.label}
                    onClick={() => setSelectedIcon(icon.value)}
                    onDoubleClick={() => submit(icon.value)}
                    className={`flex flex-col items-center gap-1 px-1 py-2 rounded-lg border transition-colors ${
                      selectedIcon === icon.value ? "border-primary bg-primary/20" : "border-gray-200 hover:bg-gray-50 hover:border-gray-300"
                    }`}
                  >
                    <CategoryIcon icon={icon.value} className="text-2xl leading-8 text-gray-800" />
                    <span className="w-full truncate text-center text-xs text-gray-700">{icon.label}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}

          {tab && visibleGroups.length === 0 && (
            <div className="text-center py-8 text-gray-600">
              <span className="material-symbols-outlined text-4xl mb-2 block">search_off</span>
              <p>找不到符合「{searchTerm.trim()}」的{tab.label}，換個說法試試</p>
            </div>
          )}
        </div>

        <div className="p-4 sm:px-6 border-t border-gray-200 flex flex-wrap items-center justify-end gap-3">
          <div className="w-full sm:w-auto sm:mr-auto flex items-center gap-2 text-sm text-gray-700 min-h-8">
            {selectedIcon ? (
              <>
                <CategoryIcon icon={selectedIcon} className="text-2xl" />
                已選擇：{findLabel(selectedIcon)}
              </>
            ) : (
              "尚未選擇"
            )}
          </div>
          <button type="button" onClick={() => submit("")} className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
            清除
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!selectedIcon || uploading}
            onClick={() => submit(selectedIcon)}
            className="px-5 py-2 bg-primary text-gray-900 font-bold rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            確認
          </button>
        </div>
      </div>
    </div>
  );
}
