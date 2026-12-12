import { useState, useEffect, useRef, useMemo } from "react";
import dynamic from "next/dynamic";
import "react-quill-new/dist/quill.snow.css";
import {
  EMAIL_TEMPLATE_GROUPS,
  EMAIL_TEMPLATE_META,
  fillTemplateSample,
  missingRequiredVariables,
} from "@/lib/emailTemplateMeta";

type EditorMode = "preview" | "html" | "visual";

const EDITOR_MODES: { id: EditorMode; label: string }[] = [
  { id: "preview", label: "預覽" },
  { id: "html", label: "HTML 原始碼" },
  { id: "visual", label: "視覺編輯" },
];

// Dynamic import for ReactQuill to avoid SSR issues
const ReactQuill = dynamic(() => import("react-quill-new"), { ssr: false }) as any;

interface EmailTemplate {
  id: number;
  key: string;
  subject: string;
  body: string;
  updated_at: string;
}

interface Category {
  id: number;
  name: string;
  level: number;
}

interface Relation {
  parent_category_id: number;
  child_category_id: number;
}

export default function EmailTemplateManager() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<EmailTemplate | null>(null);
  const [formData, setFormData] = useState({ subject: "", body: "" });
  const [saving, setSaving] = useState(false);
  const [sendingPromo, setSendingPromo] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorMode>("preview");
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const quillRef = useRef<any>(null);
  const htmlRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Product Selection for Promo
  const [products, setProducts] = useState<any[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Categories for Filter
  const [categories, setCategories] = useState<Category[]>([]);
  const [relations, setRelations] = useState<Relation[]>([]);
  const [selectedL1, setSelectedL1] = useState<number | null>(null);
  const [selectedL2, setSelectedL2] = useState<number | null>(null);
  const [selectedL3, setSelectedL3] = useState<number | null>(null);

  useEffect(() => {
    fetchTemplates();
    fetchCategories();
    fetchRelations();
  }, []);

  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/email-templates");
      if (res.ok) {
        const data = await res.json();
        setTemplates(data);
      }
    } catch (err) {
      console.error("Failed to fetch templates:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch("/api/categories");
      if (res.ok) {
        const data = await res.json();
        setCategories(data);
      }
    } catch (err) {
      console.error("Failed to fetch categories:", err);
    }
  };

  const fetchRelations = async () => {
    try {
      const res = await fetch("/api/category-relations");
      if (res.ok) {
        const data = await res.json();
        setRelations(data);
      }
    } catch (err) {
      console.error("Failed to fetch relations:", err);
    }
  };

  const fetchProducts = async (categoryId?: number | null) => {
    try {
      setLoadingProducts(true);
      // Fetch products, optionally filter by category
      let url = "/api/products?limit=50&status=published";
      if (categoryId) {
        url += `&category_id=${categoryId}`;
      }
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const productList = data.data || [];
        setProducts(productList);
        // Only default select if no category filter (initial load)
        if (!categoryId && selectedProductIds.length === 0) {
          setSelectedProductIds(productList.slice(0, 5).map((p: any) => p.id));
        }
      }
    } catch (err) {
      console.error("Failed to fetch products:", err);
    } finally {
      setLoadingProducts(false);
    }
  };

  const isDirty =
    selectedTemplate !== null &&
    (formData.subject !== selectedTemplate.subject || formData.body !== selectedTemplate.body);

  const handleSelect = (t: EmailTemplate) => {
    if (t.id === selectedTemplate?.id) return;
    if (isDirty && !confirm("目前的修改尚未儲存，確定要切換模板嗎？")) return;
    setSelectedTemplate(t);
    setFormData({ subject: t.subject, body: t.body });
    setEditorMode("preview");
    setStatus(null);
    // 手機版列表在上、編輯區在下，選取後捲到編輯區
    if (window.matchMedia("(max-width: 767px)").matches) {
      requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    if (t.key === 'new_product_promo') {
      fetchProducts(selectedL3 || selectedL2 || selectedL1 || null);
    }
  };

  // Derived categories
  const l1Categories = categories.filter(c => c.level === 1);
  const l2Categories = useMemo(() => {
    if (!selectedL1) return [];
    const childIds = relations.filter(r => r.parent_category_id === selectedL1).map(r => r.child_category_id);
    return categories.filter(c => c.level === 2 && childIds.includes(c.id));
  }, [selectedL1, categories, relations]);
  
  const l3Categories = useMemo(() => {
    if (!selectedL2) return [];
    const childIds = relations.filter(r => r.parent_category_id === selectedL2).map(r => r.child_category_id);
    return categories.filter(c => c.level === 3 && childIds.includes(c.id));
  }, [selectedL2, categories, relations]);

  const handleL1Change = (id: number) => {
    setSelectedL1(id);
    setSelectedL2(null);
    setSelectedL3(null);
    fetchProducts(id);
  };

  const handleL2Change = (id: number) => {
    setSelectedL2(id);
    setSelectedL3(null);
    fetchProducts(id);
  };

  const handleL3Change = (id: number) => {
    setSelectedL3(id);
    fetchProducts(id);
  };

  const handleSave = async () => {
    if (!selectedTemplate) return;
    const missing = missingRequiredVariables(selectedTemplate.key, formData.subject, formData.body);
    if (missing.length) {
      setStatus({ type: "error", text: `內容必須包含變數 ${missing.join("、")}，否則信件無法正常使用。` });
      return;
    }
    try {
      setSaving(true);
      setStatus(null);
      const res = await fetch(`/api/admin/email-templates/${selectedTemplate.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const result = await res.json().catch(() => null);
      if (res.ok && result) {
        setSelectedTemplate(result);
        setFormData({ subject: result.subject, body: result.body });
        setTemplates((list) => list.map((t) => (t.id === result.id ? result : t)));
        setStatus({ type: "success", text: "模板已儲存，之後寄出的信件會使用新內容。" });
      } else {
        setStatus({ type: "error", text: result?.error || "儲存失敗，請稍後重試。" });
      }
    } catch (err) {
      console.error("Failed to save template:", err);
      setStatus({ type: "error", text: "儲存失敗，請檢查網路連線後重試。" });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (!selectedTemplate) return;
    setFormData({ subject: selectedTemplate.subject, body: selectedTemplate.body });
    setStatus(null);
  };

  /** 插入變數：HTML 模式插在游標處、視覺模式插在編輯器選取處、預覽模式複製到剪貼簿。 */
  const insertVariable = async (key: string) => {
    const token = `{${key}}`;
    if (editorMode === "html" && htmlRef.current) {
      const el = htmlRef.current;
      const start = el.selectionStart ?? formData.body.length;
      const end = el.selectionEnd ?? start;
      const body = formData.body.slice(0, start) + token + formData.body.slice(end);
      setFormData((prev) => ({ ...prev, body }));
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
      return;
    }
    if (editorMode === "visual") {
      const quill = quillRef.current?.getEditor();
      if (quill) {
        const range = quill.getSelection(true);
        quill.insertText(range?.index ?? quill.getLength() - 1, token, "user");
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(token);
      setStatus({ type: "success", text: `已複製 ${token}，可貼到主旨或內容中。` });
    } catch {
      setStatus({ type: "error", text: `無法複製，請手動輸入 ${token}。` });
    }
  };

  const handleSendPromo = async () => {
    if (selectedProductIds.length === 0) {
      alert("請至少選擇一個商品");
      return;
    }
    if (!confirm(`確定要發送此促銷郵件給所有會員嗎？(包含 ${selectedProductIds.length} 個選定商品)`)) return;

    try {
      setSendingPromo(true);
      const res = await fetch("/api/admin/email/send-promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          templateKey: 'new_product_promo',
          productIds: selectedProductIds
        }),
      });

      const result = await res.json();
      if (res.ok) {
        alert(`發送成功！\n成功: ${result.successCount}\n失敗: ${result.failCount}`);
      } else {
        alert(`發送失敗: ${result.error}`);
      }
    } catch (err) {
      console.error("Failed to send promo:", err);
      alert("發送發生錯誤");
    } finally {
      setSendingPromo(false);
    }
  };

  const imageHandler = () => {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', 'image/*');
    input.click();

    input.onchange = async () => {
      const file = input.files ? input.files[0] : null;
      if (!file) return;

      const formData = new FormData();
      formData.append('file', file);

      try {

        const res = await fetch('/api/upload', {
          method: 'POST',
          body: formData
        });

        const rawText = await res.text();
        const data = (() => {
          try {
            return rawText ? JSON.parse(rawText) : {};
          } catch {
            return null;
          }
        })();

        if (!res.ok) {
          alert((data as any)?.error || rawText || '圖片上傳失敗');
          return;
        }

        if (data && (data as any).url) {
          const quill = quillRef.current?.getEditor();
          const range = quill?.getSelection(true);
          if (quill && range) {
            quill.insertEmbed(range.index, 'image', (data as any).url);
          }
        } else {
          alert((data as any)?.error || '圖片上傳失敗');
        }
      } catch (err) {
        console.error("Upload failed", err);
        alert('圖片上傳發生錯誤');
      }
    };
  };

  const modules = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'header': [1, 2, false] }],
        ['bold', 'italic', 'underline', 'strike', 'blockquote'],
        [{ 'list': 'ordered' }, { 'list': 'bullet' }, { 'indent': '-1' }, { 'indent': '+1' }],
        ['link', 'image'],
        ['clean']
      ],
      handlers: {
        image: imageHandler
      }
    }
  }), []);

  const templateName = (key: string) => EMAIL_TEMPLATE_META[key]?.name || key;
  const groupedTemplates = [
    ...EMAIL_TEMPLATE_GROUPS.map((g) => ({
      ...g,
      items: templates.filter((t) => EMAIL_TEMPLATE_META[t.key]?.group === g.id),
    })),
    { id: "other", label: "其他", items: templates.filter((t) => !EMAIL_TEMPLATE_META[t.key]) },
  ].filter((g) => g.items.length > 0);
  const selectedMeta = selectedTemplate ? EMAIL_TEMPLATE_META[selectedTemplate.key] : undefined;

  return (
    <div className="py-6 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Template List */}
        <div className="md:col-span-1 rounded-xl border border-border-light bg-card-light overflow-hidden self-start">
          {loading ? (
            <p className="p-4 text-sm text-text-secondary-light">載入中...</p>
          ) : templates.length === 0 ? (
            <p className="p-4 text-sm text-text-secondary-light">尚無模板資料</p>
          ) : (
            groupedTemplates.map((group) => (
              <div key={group.id} className="border-b border-border-light last:border-b-0">
                <h3 className="px-4 pt-4 pb-2 text-xs font-bold text-text-secondary-light">{group.label}</h3>
                <div className="pb-2">
                  {group.items.map((t) => {
                    const active = selectedTemplate?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => handleSelect(t)}
                        aria-current={active ? "true" : undefined}
                        className={`w-full text-left px-4 py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 ${
                          active ? "bg-primary/20" : "hover:bg-background-light"
                        }`}
                      >
                        <p className={`text-sm ${active ? "font-bold text-text-primary-light" : "font-medium text-text-primary-light"}`}>
                          {templateName(t.key)}
                        </p>
                        <p className="text-xs text-text-secondary-light truncate mt-1">{t.subject}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Editor */}
        <div ref={editorRef} className="md:col-span-2 scroll-mt-4 rounded-xl border border-border-light bg-card-light p-6">
          {selectedTemplate ? (
            <div className="space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-lg font-bold text-text-primary-light">
                    {templateName(selectedTemplate.key)}
                  </h2>
                  <p className="text-sm text-text-secondary-light mt-1">
                    {selectedMeta?.description || "系統信件模板"}
                    <span className="ml-2 font-mono text-xs">({selectedTemplate.key})</span>
                  </p>
                </div>
                {selectedTemplate.key === 'new_product_promo' && (
                  <button
                    onClick={handleSendPromo}
                    disabled={sendingPromo || saving}
                    className="px-4 py-2 bg-success text-white text-sm font-bold rounded-lg hover:bg-success/90 disabled:opacity-50 flex items-center gap-2"
                  >
                    {sendingPromo ? "發送中..." : (
                      <>
                        <span className="material-symbols-outlined text-sm">send</span>
                        發送給所有會員
                      </>
                    )}
                  </button>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary-light mb-1">郵件主旨</label>
                <input
                  type="text"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                />
              </div>

              {selectedTemplate.key === 'new_product_promo' && (
                <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    選擇要推廣的商品 (將顯示於 {"{product_list}"})
                  </label>

                  {/* Category Filter */}
                  <div className="flex gap-2 mb-3">
                    <select
                      value={selectedL1 || ""}
                      onChange={(e) => handleL1Change(Number(e.target.value))}
                      className="px-2 py-1 text-sm border rounded"
                    >
                      <option value="">全部一級分類</option>
                      {l1Categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    
                    <select
                      value={selectedL2 || ""}
                      onChange={(e) => handleL2Change(Number(e.target.value))}
                      className="px-2 py-1 text-sm border rounded"
                      disabled={!selectedL1}
                    >
                      <option value="">全部二級分類</option>
                      {l2Categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>

                    <select
                      value={selectedL3 || ""}
                      onChange={(e) => handleL3Change(Number(e.target.value))}
                      className="px-2 py-1 text-sm border rounded"
                      disabled={!selectedL2}
                    >
                      <option value="">全部三級分類</option>
                      {l3Categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>

                  {loadingProducts ? (
                    <p className="text-sm text-gray-500">載入商品中...</p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto grid grid-cols-1 gap-2 border border-gray-300 rounded p-2 bg-white">
                      {products.length === 0 && <p className="text-sm text-gray-400 p-2">無符合商品</p>}
                      {products.map(p => (
                        <label key={p.id} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-gray-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={selectedProductIds.includes(p.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedProductIds([...selectedProductIds, p.id]);
                              } else {
                                setSelectedProductIds(selectedProductIds.filter(id => id !== p.id));
                              }
                            }}
                            className="rounded border-gray-300"
                          />
                          <span className="flex-1 truncate">{p.title_zh || p.title_original}</span>
                          <span className="text-gray-500 text-xs">NT$ {p.retail_price_twd}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-gray-500 mt-2">已選擇 {selectedProductIds.length} 個商品</p>
                </div>
              )}

              {selectedMeta && selectedMeta.variables.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-text-primary-light mb-1">可用變數</p>
                  <p className="text-xs text-text-secondary-light mb-2">
                    寄信時會自動換成實際資料。
                    {editorMode === "preview" ? "點一下即可複製。" : "點一下插入到游標位置。"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedMeta.variables.map((variable) => (
                      <button
                        key={variable.key}
                        type="button"
                        onClick={() => insertVariable(variable.key)}
                        title={`範例：${variable.sample.replace(/<[^>]+>/g, " ")}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border-light bg-background-light px-2.5 py-1 text-xs hover:border-primary hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      >
                        <span className="font-mono">{`{${variable.key}}`}</span>
                        <span className="text-text-secondary-light">{variable.label}</span>
                        {variable.required && <span className="font-bold text-danger">必填</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-end justify-between border-b border-border-light mb-3">
                  <p className="text-sm font-medium text-text-primary-light pb-2">郵件內容</p>
                  <div role="tablist" className="flex gap-4">
                    {EDITOR_MODES.map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={editorMode === mode.id}
                        onClick={() => setEditorMode(mode.id)}
                        className={`-mb-px border-b-2 pb-2 text-sm transition-colors focus:outline-none focus-visible:underline ${
                          editorMode === mode.id
                            ? "border-primary font-bold text-text-primary-light"
                            : "border-transparent text-text-secondary-light hover:text-text-primary-light"
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {editorMode === "preview" && (
                  <div className="rounded-lg border border-border-light overflow-hidden">
                    <div className="bg-background-light px-4 py-2 text-sm border-b border-border-light">
                      <span className="text-text-secondary-light">主旨：</span>
                      <span className="text-text-primary-light">
                        {fillTemplateSample(formData.subject, selectedTemplate.key)}
                      </span>
                    </div>
                    <iframe
                      title="信件預覽"
                      sandbox=""
                      srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:0;padding:24px;background:#fff">${fillTemplateSample(formData.body, selectedTemplate.key)}</body></html>`}
                      className="block w-full h-[32rem] bg-white"
                    />
                    <p className="px-4 py-2 text-xs text-text-secondary-light border-t border-border-light">
                      預覽以範例資料代入變數，實際寄出時會換成會員的資料。
                    </p>
                  </div>
                )}

                {editorMode === "html" && (
                  <textarea
                    ref={htmlRef}
                    value={formData.body}
                    onChange={(e) => setFormData({ ...formData, body: e.target.value })}
                    spellCheck={false}
                    aria-label="郵件內容 HTML 原始碼"
                    className="block w-full h-[32rem] rounded-lg border border-border-light bg-background-light p-3 font-mono text-xs leading-relaxed text-text-primary-light focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                )}

                {editorMode === "visual" && (
                  <>
                    <p className="text-xs text-text-secondary-light mb-2">
                      視覺編輯適合修改文字與插入圖片；它可能會移除部分版面樣式（例如置中、按鈕顏色），需要保留原版面請改用「HTML 原始碼」。
                    </p>
                    <div className="bg-white">
                      <ReactQuill
                        ref={quillRef}
                        theme="snow"
                        value={formData.body}
                        onChange={(value: string, _delta: unknown, source: string) => {
                          // 只接受使用者輸入；載入時編輯器自動整理 HTML 不算修改
                          if (source === "user") setFormData((prev) => ({ ...prev, body: value }));
                        }}
                        modules={modules}
                        className="h-96 mb-12"
                      />
                    </div>
                  </>
                )}
              </div>

              {status && (
                <p
                  role={status.type === "error" ? "alert" : "status"}
                  className={`rounded-lg px-3 py-2 text-sm ${
                    status.type === "error" ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
                  }`}
                >
                  {status.text}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-4">
                {isDirty && <span className="mr-auto text-sm text-text-secondary-light">有尚未儲存的修改</span>}
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={!isDirty || saving}
                  className="px-4 py-2 rounded-lg border border-border-light text-sm text-text-primary-light hover:bg-background-light disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  還原
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || !isDirty}
                  className="px-6 py-2 rounded-lg bg-primary text-white font-bold hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? "儲存中..." : "儲存模板"}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-text-secondary-light">
              請從左側選擇要編輯的模板
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
