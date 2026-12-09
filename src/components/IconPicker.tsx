"use client";

import { useEffect, useState } from "react";
import CategoryIcon from "@/components/CategoryIcon";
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

const countIcons = (groups: IconGroup[]) => groups.reduce((sum, g) => sum + g.icons.length, 0);

const findLabel = (value: string) =>
  [...FLAG_GROUPS, ...ICON_GROUPS].flatMap((g) => g.icons).find((i) => i.value === value)?.label ?? value;

export default function IconPicker({ value, onChange, onClose }: IconPickerProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedIcon, setSelectedIcon] = useState(value || "");
  const [activeTab, setActiveTab] = useState<"flags" | "icons">(value && /^[a-z0-9_]+$/.test(value) ? "icons" : "flags");
  const [activeGroup, setActiveGroup] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const tab = TABS.find((t) => t.id === activeTab)!;
  const keyword = searchTerm.trim().toLowerCase();

  // 搜尋時跨所有分組；可用中文名稱、分組名稱或英文名稱
  const visibleGroups = tab.groups
    .filter((g) => keyword || !activeGroup || g.title === activeGroup)
    .map((g) => ({
      ...g,
      icons:
        !keyword || g.title.includes(keyword)
          ? g.icons
          : g.icons.filter((i) => i.label.toLowerCase().includes(keyword) || i.value.replace(/_/g, " ").includes(keyword.replace(/_/g, " "))),
    }))
    .filter((g) => g.icons.length > 0);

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
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={activeTab === t.id}
                onClick={() => {
                  setActiveTab(t.id);
                  setActiveGroup("");
                }}
                className={`flex-1 px-4 py-2 rounded-md text-sm transition-colors ${
                  activeTab === t.id ? "bg-white text-gray-900 font-bold shadow-sm" : "text-gray-600 font-medium hover:text-gray-900"
                }`}
              >
                {t.label}（{countIcons(t.groups)}）
              </button>
            ))}
          </div>

          <input
            type="search"
            autoFocus
            aria-label={`搜尋${tab.label}`}
            placeholder={activeTab === "flags" ? "搜尋國家，例如：日本" : "搜尋圖標，例如：杯、寵物、coffee"}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg placeholder:text-gray-500 focus:ring-2 focus:ring-primary focus:border-transparent"
          />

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

          {visibleGroups.length === 0 && (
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
            disabled={!selectedIcon}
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
