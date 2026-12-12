import { useState, useEffect, useRef } from "react";

interface ProductImage {
  url: string;
  sort: number;
  is_product?: boolean;
  is_description?: boolean;
}

// 高度超過寬度這個倍數時視為長圖，自動設為描述圖
const LONG_IMAGE_RATIO = 2;

interface Product {
  id: number;
  sku: string;
  title_zh: string;
  title_original: string;
  desc_zh?: string;
  desc_original?: string;
  retail_price_twd: number;
  wholesale_price_twd: number | null;
  cost_twd?: number | null;
  cover_image_url?: string | null;
  status: string;
  tags?: { id: number; name: string; category?: string }[];
  category_ids?: number[];
}

interface Category {
  id: number;
  slug: string;
  name: string;
  level: number;
  sort: number;
  description: string;
  icon?: string;
  active: boolean;
  created_at: string;
}

interface ProductManagerProps {
  productSearch: string;
  setProductSearch: (value: string) => void;
  searchSubmit: number;
}

export default function ProductManager({ productSearch, setProductSearch, searchSubmit }: ProductManagerProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryRelations, setCategoryRelations] = useState<any[]>([]);
  const [tags, setTags] = useState<any[]>([]);
  const [selectedProductL1, setSelectedProductL1] = useState<number | null>(null);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productPage, setProductPage] = useState(0);
  const [productTotal, setProductTotal] = useState(0);
  const pageSize = 40;
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [bulkDeleteDays, setBulkDeleteDays] = useState(60);
  const [bulkDeleteMode, setBulkDeleteMode] = useState<"or" | "and">("or");
  const [bulkDeleteL1Id, setBulkDeleteL1Id] = useState<number | null>(null);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [showOldProductDeletePanel, setShowOldProductDeletePanel] = useState(false);
  const [bulkCategoryL1Id, setBulkCategoryL1Id] = useState<number | null>(null);
  const [bulkCategoryL2Id, setBulkCategoryL2Id] = useState<number | null>(null);
  const [bulkCategoryL3Id, setBulkCategoryL3Id] = useState<number | null>(null);
  const [bulkCategoryLoading, setBulkCategoryLoading] = useState(false);
  const [showBulkCategoryPanel, setShowBulkCategoryPanel] = useState(false);
  const [bulkSpecTemplateId, setBulkSpecTemplateId] = useState<string>("");
  const [bulkSpecTemplateLoading, setBulkSpecTemplateLoading] = useState(false);
  const [showBulkTagEditor, setShowBulkTagEditor] = useState(false);
  const [bulkTagCategory, setBulkTagCategory] = useState<string>("A1");
  const [bulkEditTagId, setBulkEditTagId] = useState<number | null>(null);
  const [bulkTagActionLoading, setBulkTagActionLoading] = useState(false);
  const [showProductEdit, setShowProductEdit] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [tagSearchTerm, setTagSearchTerm] = useState("");
  const [productEditForm, setProductEditForm] = useState({
    sku: "",
    title_zh: "",
    title_original: "",
    desc_zh: "",
    desc_original: "",
    retail_price_twd: 0,
    wholesale_price_twd: 0,
    cost_twd: 0,
    status: "draft" as "draft" | "published",
    images: [] as ProductImage[],
    l1Id: null as number | null,
    l2Id: null as number | null,
    l3Ids: [] as number[],
  });
  
  // Spec & Variant Management
  interface Spec {
    name: string;
    values: string[];
  }
  interface Variant {
    id: string; // temp ID or real ID
    options: Record<string, string>;
    price: number;
    stock: number;
    sku: string;
  }
  const [specs, setSpecs] = useState<Spec[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);

  // 規格範本
  interface SpecTemplate {
    id: string;
    name: string;
    specs: Spec[];
  }
  const [specTemplates, setSpecTemplates] = useState<SpecTemplate[]>([]);

  const [isTranslating, setIsTranslating] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [backfillStatus, setBackfillStatus] = useState<string | null>(null);
  const [showImageUrlInput, setShowImageUrlInput] = useState(false);
  const [imageUrlText, setImageUrlText] = useState("");
  const imageJsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetchCategories();
    fetchSpecTemplates();
    fetchTags();
    fetchCategoryRelations();
  }, []);

  // 首次載入，以及頁首搜尋框送出時重新查詢
  useEffect(() => {
    fetchProducts(0, selectedProductL1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchSubmit]);

  // L1／L2 變更時由下拉選單的 onChange 重設下層分類；不用 useEffect，避免開啟編輯時清掉剛載入的分類

  useEffect(() => {
    setBulkCategoryL2Id(null);
    setBulkCategoryL3Id(null);
  }, [bulkCategoryL1Id]);

  useEffect(() => {
    setBulkCategoryL3Id(null);
  }, [bulkCategoryL2Id]);

  const fetchSpecTemplates = async () => {
    try {
      const res = await fetch("/api/admin/spec-templates");
      if (res.ok) {
        const data = await res.json();
        setSpecTemplates(data);
      }
    } catch (err) {
      console.error("Failed to fetch spec templates:", err);
    }
  };

  // Helper to ensure HTTPS URLs
  const ensureHttps = (url: string) => {
    if (!url) return url;
    return url.replace(/^http:/, 'https:');
  };

  const appendImages = (urls: string[]) => {
    if (urls.length === 0) return;
    setProductEditForm(prev => {
      const start = prev.images.length;
      const normalized = urls.map((url, idx) => ({
        url: ensureHttps(url),
        sort: start + idx,
        is_product: true,
        is_description: false,
      }));
      return { ...prev, images: [...prev.images, ...normalized] };
    });
  };

  const handleUploadImages = async (fileList: FileList | null, asDescription = false) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setIsUploading(true);
    const failed: string[] = [];
    for (const file of files) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/upload", { method: "POST", body: formData });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.url) {
          throw new Error(data?.error || `伺服器回應 ${res.status}`);
        }

        const isDescription = asDescription || data.height > data.width * LONG_IMAGE_RATIO;
        setProductEditForm(prev => ({
          ...prev,
          images: [
            ...prev.images,
            {
              url: data.url,
              sort: prev.images.length,
              is_product: !isDescription,
              is_description: isDescription,
            },
          ],
        }));
      } catch (err) {
        console.error("Upload failed:", file.name, err);
        failed.push(`${file.name}：${err instanceof Error ? err.message : "未知錯誤"}`);
      }
    }
    setIsUploading(false);

    if (failed.length > 0) {
      alert(`以下 ${failed.length} 張圖片上傳失敗，請重新上傳：\n${failed.join("\n")}`);
    }
  };

  // 分批為缺長圖的 Toybox 商品補上描述圖，不改動其他資料
  const handleBackfillLongImages = async () => {
    if (!confirm("將為所有缺少長圖的 Toybox 商品補上長圖，不會更動價格、分類與標題。確定開始嗎？")) return;

    setBackfillStatus("補抓中...");
    let total = 0;
    let processed = 0;
    let updated = 0;
    const noImage: string[] = [];
    const failed: string[] = [];
    let stopped = "";
    try {
      let afterId: number | null = 0;
      while (afterId !== null) {
        const res: Response = await fetch("/api/admin/products/backfill-long-images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ after_id: afterId }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) throw new Error(data?.error || `伺服器回應 ${res.status}`);
        total ||= data.pending;
        processed += data.processed;
        updated += data.updated;
        noImage.push(...data.noImage);
        failed.push(...data.failed.map((f: { sku: string; reason: string }) => `${f.sku}（${f.reason}）`));
        setBackfillStatus(`補抓中 ${processed}/${total}`);
        afterId = data.nextAfterId;
      }
    } catch (err) {
      stopped = `中途停止：${err instanceof Error ? err.message : "未知錯誤"}，可再次執行繼續。\n`;
    } finally {
      setBackfillStatus(null);
    }
    const list = (items: string[]) => items.slice(0, 20).join("、") + (items.length > 20 ? "…" : "");
    alert(
      `${stopped}已檢查 ${processed} 件，補上長圖 ${updated} 件。` +
        (noImage.length ? `\n來源沒有長圖 ${noImage.length} 件：${list(noImage)}` : "") +
        (failed.length ? `\n讀取失敗 ${failed.length} 件：${list(failed)}` : "")
    );
  };

  const extractUrlsFromText = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    let urls: string[] = [];

    const tryJson = (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          if (parsed.every(item => typeof item === "string")) {
            return parsed as string[];
          }
          const firstWithImages = parsed.find((item) => Array.isArray(item?.images));
          if (firstWithImages?.images) {
            return firstWithImages.images as string[];
          }
        } else if (Array.isArray(parsed?.images)) {
          return parsed.images as string[];
        }
      } catch (_) {
        return null;
      }
      return null;
    };

    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const jsonUrls = tryJson(trimmed);
      if (jsonUrls && jsonUrls.length > 0) {
        urls = jsonUrls;
      }
    }

    if (urls.length === 0) {
      urls = trimmed
        .split(/[\n,]/)
        .map((line) => line.trim())
        .filter(Boolean);
    }

    return Array.from(new Set(urls));
  };

  const handleAddImageUrls = () => {
    const urls = extractUrlsFromText(imageUrlText);
    if (urls.length === 0) {
      alert("請輸入至少一個有效的圖片連結");
      return;
    }
    appendImages(urls);
    setImageUrlText("");
    setShowImageUrlInput(false);
  };

  const handleImageJsonFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      let urls: string[] | null = null;
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        if (parsed.every((item) => typeof item === "string")) {
          urls = parsed as string[];
        } else {
          const targetCode = productEditForm.sku?.trim();
          const matched = targetCode
            ? parsed.find((item: any) => String(item?.productCode) === targetCode)
            : null;
          if (matched?.images && Array.isArray(matched.images)) {
            urls = matched.images as string[];
          } else {
            const firstWithImages = parsed.find((item: any) => Array.isArray(item?.images));
            if (firstWithImages?.images) {
              urls = firstWithImages.images as string[];
            }
          }
        }
      } else if (parsed?.images && Array.isArray(parsed.images)) {
        urls = parsed.images as string[];
      }

      if (!urls || urls.length === 0) {
        alert("在 JSON 檔案中找不到 images 陣列");
        return;
      }
      appendImages(urls);
    } catch (err) {
      console.error("Failed to import image JSON:", err);
      alert("解析 JSON 檔案失敗，請確認格式");
    } finally {
      if (imageJsonInputRef.current) {
        imageJsonInputRef.current.value = "";
      }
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

  const fetchTags = async () => {
    try {
      const res = await fetch("/api/tags");
      if (res.ok) {
        const data = await res.json();
        setTags(data);
      }
    } catch (err) {
      console.error("Failed to fetch tags:", err);
    }
  };

  const fetchCategoryRelations = async () => {
    try {
      const res = await fetch("/api/category-relations");
      if (res.ok) {
        const data = await res.json();
        setCategoryRelations(data);
      }
    } catch (err) {
      console.error("Failed to fetch category relations:", err);
    }
  };

  const fetchProducts = async (page: number = 0, l1Id: number | null = null) => {
    try {
      setProductsLoading(true);
      const offset = page * pageSize;
      let url = `/api/products?limit=${pageSize}&offset=${offset}`;

      const search = productSearch.trim();
      if (search) {
        url += `&search=${encodeURIComponent(search)}`;
      }

      if (l1Id) {
        url += `&category_id=${l1Id}`;
      }

      const res = await fetch(url);
      if (res.ok) {
        const result = await res.json();
        setProducts(result.data || []);
        setProductTotal(result.count || 0);
        setProductPage(page);
      }
    } catch (err) {
      console.error("Failed to fetch products:", err);
    } finally {
      setProductsLoading(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectedProductIds.length === products.length) {
      setSelectedProductIds([]);
    } else {
      setSelectedProductIds(products.map((p) => p.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const batchUpdateStatus = async (newStatus: "draft" | "published") => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    const res = await fetch("/api/products/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status", ids: selectedProductIds, status: newStatus }),
    });
    if (res.ok) {
      setSelectedProductIds([]);
      fetchProducts(productPage, selectedProductL1);
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j?.error || "操作失敗");
    }
  };

  const batchStripVendorCode = async () => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    if (!confirm(`將移除選取 ${selectedProductIds.length} 件商品品名中的括號數字編號，例如「（41123）」，文字括號會保留。確定執行？`)) return;
    const res = await fetch("/api/products/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "strip_vendor_code", ids: selectedProductIds }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) {
      alert(`已更新 ${j?.updated ?? 0} 件商品品名`);
      setSelectedProductIds([]);
      fetchProducts(productPage, selectedProductL1);
    } else {
      alert(j?.error || "移除品名編號失敗");
    }
  };

  const batchDelete = async () => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    if (!confirm(`確定刪除選取的 ${selectedProductIds.length} 件商品？`)) return;
    const res = await fetch("/api/products/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", ids: selectedProductIds }),
    });
    if (res.ok) {
      setSelectedProductIds([]);
      fetchProducts(productPage, selectedProductL1);
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j?.error || "刪除失敗");
    }
  };

  const batchUpdateCategory = async () => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    if (!bulkCategoryL1Id) return alert("請先選擇 L1 分類");

    const categoryIds = [bulkCategoryL1Id, bulkCategoryL2Id, bulkCategoryL3Id].filter(Boolean) as number[];
    const l1Name = categories.find((c) => c.id === bulkCategoryL1Id)?.name || `#${bulkCategoryL1Id}`;
    const l2Name = bulkCategoryL2Id
      ? categories.find((c) => c.id === bulkCategoryL2Id)?.name || `#${bulkCategoryL2Id}`
      : "未指定";
    const l3Name = bulkCategoryL3Id
      ? categories.find((c) => c.id === bulkCategoryL3Id)?.name || `#${bulkCategoryL3Id}`
      : "未指定";

    const summary = [
      `確定要批量更新 ${selectedProductIds.length} 件商品分類嗎？`,
      `- L1：${l1Name}`,
      `- L2：${l2Name}`,
      `- L3：${l3Name}`,
    ].join("\n");

    if (!confirm(summary)) return;

    try {
      setBulkCategoryLoading(true);
      const res = await fetch("/api/products/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "category", ids: selectedProductIds, category_ids: categoryIds }),
      });

      if (res.ok) {
        alert("批量分類更新完成");
        setSelectedProductIds([]);
        fetchProducts(productPage, selectedProductL1);
      } else {
        const j = await res.json().catch(() => ({}));
        alert(j?.error || "批量分類更新失敗");
      }
    } catch (err) {
      console.error("batch category update failed:", err);
      alert("批量分類更新發生錯誤");
    } finally {
      setBulkCategoryLoading(false);
    }
  };

  const batchApplyTag = async () => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    if (!bulkEditTagId) return alert("請先選擇要套用的標籤");
    const tagName = tags.find((t) => t.id === bulkEditTagId)?.name || `#${bulkEditTagId}`;
    if (!confirm(`確定要將標籤「${tagName}」套用到這 ${selectedProductIds.length} 件商品嗎？`)) return;

    try {
      setBulkTagActionLoading(true);
      const action = bulkTagCategory === "A1" ? "add_brand" : "add_tag";
      const res = await fetch("/api/products/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ids: selectedProductIds, tag_id: bulkEditTagId }),
      });

      if (res.ok) {
        alert("批量套用標籤完成");
        fetchProducts(productPage, selectedProductL1);
      } else {
        const j = await res.json().catch(() => ({}));
        alert(j?.error || "批量套用標籤失敗");
      }
    } catch (err) {
      console.error("batch apply tag failed:", err);
      alert("批量套用標籤發生錯誤");
    } finally {
      setBulkTagActionLoading(false);
    }
  };

  const batchRemoveTag = async () => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    if (!bulkEditTagId) return alert("請先選擇要移除的標籤");
    const tagName = tags.find((t) => t.id === bulkEditTagId)?.name || `#${bulkEditTagId}`;
    if (!confirm(`確定要移除這 ${selectedProductIds.length} 件商品的標籤「${tagName}」嗎？`)) return;

    try {
      setBulkTagActionLoading(true);
      const res = await fetch("/api/products/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove_tag", ids: selectedProductIds, tag_id: bulkEditTagId }),
      });

      if (res.ok) {
        alert("批量移除標籤完成");
        fetchProducts(productPage, selectedProductL1);
      } else {
        const j = await res.json().catch(() => ({}));
        alert(j?.error || "批量移除標籤失敗");
      }
    } catch (err) {
      console.error("batch remove tag failed:", err);
      alert("批量移除標籤發生錯誤");
    } finally {
      setBulkTagActionLoading(false);
    }
  };

  const batchApplySpecTemplate = async () => {
    if (selectedProductIds.length === 0) return alert("請先選擇商品");
    if (!bulkSpecTemplateId) return alert("請先選擇規格範本");
    const templateName = specTemplates.find((t) => t.id === bulkSpecTemplateId)?.name || bulkSpecTemplateId;
    if (!confirm(`確定要對 ${selectedProductIds.length} 件商品套用規格範本「${templateName}」嗎？`)) return;

    try {
      setBulkSpecTemplateLoading(true);
      const res = await fetch("/api/products/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply_spec_template",
          ids: selectedProductIds,
          spec_template_id: bulkSpecTemplateId,
        }),
      });

      if (res.ok) {
        alert("批量套用規格範本完成");
        fetchProducts(productPage, selectedProductL1);
      } else {
        const j = await res.json().catch(() => ({}));
        alert(j?.error || "批量套用規格範本失敗");
      }
    } catch (err) {
      console.error("batch apply spec template failed:", err);
      alert("批量套用規格範本發生錯誤");
    } finally {
      setBulkSpecTemplateLoading(false);
    }
  };

  const conditionalHardDelete = async () => {
    const days = Number(bulkDeleteDays);
    if (!Number.isInteger(days) || days <= 0) {
      alert("天數必須是大於 0 的整數");
      return;
    }

    const l1Name = bulkDeleteL1Id
      ? categories.find((c) => c.id === bulkDeleteL1Id)?.name || `#${bulkDeleteL1Id}`
      : "未指定";

    const modeLabel = bulkDeleteMode === "or" ? "OR（任一條件）" : "AND（同時符合）";
    const summary = [
      "確定要執行條件硬刪除嗎？",
      `- 天數條件：超過 ${days} 天（created_at）`,
      `- 條件模式：${modeLabel}`,
      `- L1 分類：${l1Name}`,
      "注意：此操作為硬刪除，無法復原。",
    ].join("\n");

    if (!confirm(summary)) return;

    try {
      setBulkDeleteLoading(true);
      const res = await fetch("/api/admin/products/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          days,
          mode: bulkDeleteMode,
          l1CategoryId: bulkDeleteL1Id,
        }),
      });

      const j = await res.json().catch(() => ({}));

      if (!res.ok) {
        alert(j?.error || "條件硬刪除失敗");
        return;
      }

      const deletedCount = Number(j?.deletedCount || 0);
      if (deletedCount === 0) {
        alert("沒有符合條件的商品");
      } else {
        alert(`刪除成功，共刪除 ${deletedCount} 件商品`);
      }

      setSelectedProductIds([]);
      fetchProducts(productPage, selectedProductL1);
    } catch (err) {
      console.error("conditional hard delete failed:", err);
      alert("條件硬刪除發生錯誤");
    } finally {
      setBulkDeleteLoading(false);
    }
  };

  const openAddProduct = () => {
    setEditingProduct(null);
    setProductEditForm({
      sku: "",
      title_zh: "",
      title_original: "",
      desc_zh: "",
      desc_original: "",
      retail_price_twd: 0,
      wholesale_price_twd: 0,
      cost_twd: 0,
      status: "draft",
      images: [],
      l1Id: null,
      l2Id: null,
      l3Ids: [],
    });
    setSpecs([]);
    setVariants([]);
    setSelectedTagIds([]);
    setShowProductEdit(true);
  };

  const openEditProduct = async (p: Product) => {
    setEditingProduct(p);
    setSpecs([]);
    setVariants([]);
    setSelectedTagIds([]);

    // Fetch product images and details (specs, variants)
    let images: ProductImage[] = [];
    let fetchedSpecs: Spec[] = [];
    let fetchedVariants: Variant[] = [];
    let fetchedL1Id: number | null = null;
    let fetchedL2Id: number | null = null;
    let fetchedL3Ids: number[] = [];
    let fetchedTagIds: number[] = [];

    try {
      const res = await fetch(`/api/admin/products/${p.id}`);
      if (res.ok) {
        const productData = await res.json();
        // Handle both array of strings (old) and array of objects (new)
        images = (productData.images || []).map((img: ProductImage, idx: number) => {
          if (typeof img === 'string') {
            return { url: img, sort: idx, is_product: true, is_description: false };
          }
          return {
            url: img.url,
            sort: img.sort ?? idx,
            is_product: img.is_product ?? true,
            is_description: img.is_description ?? false,
          };
        });
        fetchedSpecs = productData.specs || [];
        fetchedVariants = (productData.variants || []).map((v: Variant) => ({
          id: v.id,
          options: v.options,
          price: v.price,
          stock: v.stock,
          sku: v.sku
        }));

        // Init category + tags (align with CrawlerImport)
        fetchedTagIds = (productData.tag_ids || [])
          .map((x: any) => Number(x))
          .filter((n: number) => !Number.isNaN(n));
        fetchedL1Id = productData.l1Id ?? null;
        fetchedL2Id = productData.l2Id ?? null;
        fetchedL3Ids = Array.isArray(productData.l3Ids)
          ? productData.l3Ids.map((x: any) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0)
          : productData.l3Id
            ? [Number(productData.l3Id)]
            : [];
      }
    } catch (err) {
      console.error("Failed to fetch product details:", err);
    }

    // Fallback: if detail API returns no images but list had a cover image, at least show that
    if (images.length === 0 && p.cover_image_url) {
      images = [{ url: ensureHttps(p.cover_image_url), sort: 0, is_product: true, is_description: false }];
    }

    setSelectedTagIds(fetchedTagIds);
    setProductEditForm({
      sku: p.sku || "",
      title_zh: p.title_zh || "",
      title_original: p.title_original || "",
      desc_zh: p.desc_zh || "",
      desc_original: p.desc_original || "",
      retail_price_twd: Number(p.retail_price_twd || 0),
      wholesale_price_twd: Number(p.wholesale_price_twd || 0),
      cost_twd: Number(p.cost_twd || 0),
      status: (p.status === "published" ? "published" : "draft") as "draft" | "published",
      images: images,
      l1Id: fetchedL1Id,
      l2Id: fetchedL2Id,
      l3Ids: fetchedL3Ids,
    });
    setSpecs(fetchedSpecs);
    setVariants(fetchedVariants);
    setShowProductEdit(true);
  };

  const getTranslateSourceText = (field: "title" | "description") => {
    if (field === "title") {
      return String(productEditForm.title_original || productEditForm.title_zh || "").trim();
    }
    return String(productEditForm.desc_original || productEditForm.desc_zh || "").trim();
  };

  const handleTranslate = async (field: "title" | "description") => {
    const text = getTranslateSourceText(field);
    if (!text) return alert("請先填寫原文或現有內容，再執行翻譯");

    try {
      setIsTranslating(true);
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      
      if (res.ok) {
        const data = await res.json();
        if (data.translatedText) {
          setProductEditForm(prev => ({
            ...prev,
            [field === "title" ? "title_zh" : "desc_zh"]: data.translatedText
          }));
        }
      } else {
        alert("翻譯失敗，請稍後再試");
      }
    } catch (err) {
      console.error("Translation failed:", err);
      alert("翻譯發生錯誤");
    } finally {
      setIsTranslating(false);
    }
  };

  const recalculateEditPrices = () => {
    const costTwd = productEditForm.cost_twd;
    if (costTwd <= 0) {
      alert("請先設定成本價格");
      return;
    }
    const wholesaleTwd = Math.floor(costTwd * 1.25);
    const retailTwd = Math.floor(costTwd * 1.35);

    setProductEditForm(prev => ({
      ...prev,
      wholesale_price_twd: wholesaleTwd,
      retail_price_twd: retailTwd
    }));
  };

  // Spec Helpers (Copied from CrawlerImport)
  const addSpec = () => {
    setSpecs([...specs, { name: "", values: [] }]);
  };

  const updateSpecName = (idx: number, name: string) => {
    const newSpecs = [...specs];
    newSpecs[idx].name = name;
    setSpecs(newSpecs);
  };

  const addSpecValue = (idx: number, value: string) => {
    if (!value.trim()) return;
    const newSpecs = [...specs];
    if (!newSpecs[idx].values.includes(value.trim())) {
      newSpecs[idx].values.push(value.trim());
      setSpecs(newSpecs);
      generateVariants(newSpecs);
    }
  };

  const removeSpecValue = (specIdx: number, valIdx: number) => {
    const newSpecs = [...specs];
    newSpecs[specIdx].values.splice(valIdx, 1);
    setSpecs(newSpecs);
    generateVariants(newSpecs);
  };

  const removeSpec = (idx: number) => {
    const newSpecs = [...specs];
    newSpecs.splice(idx, 1);
    setSpecs(newSpecs);
    generateVariants(newSpecs);
  };

  const generateVariants = (currentSpecs: Spec[]) => {
    if (currentSpecs.length === 0) {
      setVariants([]);
      return;
    }

    // Generate Cartesian product
    const combine = (acc: Record<string, string>[], specIdx: number): Record<string, string>[] => {
      if (specIdx === currentSpecs.length) return acc;

      const spec = currentSpecs[specIdx];
      if (spec.values.length === 0) return combine(acc, specIdx + 1); // Skip empty specs

      const nextAcc: Record<string, string>[] = [];
      if (acc.length === 0) {
        spec.values.forEach(v => {
          nextAcc.push({ [spec.name]: v });
        });
      } else {
        acc.forEach(item => {
          spec.values.forEach(v => {
            nextAcc.push({ ...item, [spec.name]: v });
          });
        });
      }
      return combine(nextAcc, specIdx + 1);
    };

    const optionsList = combine([], 0);

    // Create variants preserving existing data if possible
    const newVariants = optionsList.map((opts, i) => {
      const key = JSON.stringify(opts);
      // Try to find existing variant with same options to keep price/stock
      const existing = variants.find(v => JSON.stringify(v.options) === key);
      return existing || {
        id: "temp-" + Date.now() + "-" + i,
        options: opts,
        price: productEditForm.retail_price_twd,
        stock: 10,
        sku: `${productEditForm.sku}-${i + 1}`
      };
    });

    setVariants(newVariants);
  };

    const updateVariant = (idx: number, field: keyof Variant, value: string | number | Record<string, string>) => {
    const newVariants = [...variants];
    newVariants[idx] = { ...newVariants[idx], [field]: value };
    setVariants(newVariants);
  };

  const saveEditProduct = async () => {
    // 價格強制為整數
    const toInt = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? null : Math.floor(Number(v)));
    
    // Prepare images payload
    const imagesPayload = productEditForm.images.map((img, idx) => ({
      url: img.url,
      sort: idx, // Ensure sort order follows array order
      is_product: img.is_product, // Note: backend currently only stores url and sort
      is_description: img.is_description
    }));

    const payload = {
      sku: productEditForm.sku,
      title_zh: productEditForm.title_zh,
      title_original: productEditForm.title_original,
      desc_zh: productEditForm.desc_zh,
      desc_original: productEditForm.desc_original,
      retail_price_twd: toInt(productEditForm.retail_price_twd),
      wholesale_price_twd: toInt(productEditForm.wholesale_price_twd),
      cost_twd: toInt(productEditForm.cost_twd),
      status: productEditForm.status,
      images: imagesPayload,
      specs: specs,
      category_ids: [productEditForm.l1Id, productEditForm.l2Id, ...productEditForm.l3Ids].filter(Boolean),
      tag_ids: selectedTagIds,
      variants: variants.map(v => ({
        name: Object.values(v.options).join(" / "),
        options: v.options,
        price: toInt(v.price),
        stock: toInt(v.stock),
        sku: v.sku
      }))
    };

    let res;
    if (editingProduct) {
      res = await fetch(`/api/products/${editingProduct.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } else {
      res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }

    if (res.ok) {
      setShowProductEdit(false);
      setEditingProduct(null);
      fetchProducts(productPage, selectedProductL1);
      alert(editingProduct ? "保存成功" : "新增成功");
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j?.error || "保存失敗");
    }
  };

  const deleteProduct = async (id: number) => {
    if (!confirm("確定刪除此商品？")) return;
    const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
    if (res.ok) {
      fetchProducts(productPage, selectedProductL1);
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j?.error || "刪除失敗");
    }
  };

  const tagCategoryLabelMap: Record<string, string> = {
    A1: "品牌",
    A2: "屬性",
    A3: "活動",
  };
  const tagCategoryOptions = Array.from(new Set(tags.map((t) => String(t.category || "")).filter(Boolean))).map((code) => ({
    code,
    label: tagCategoryLabelMap[code] || code,
  }));
  const filteredBulkTags = tags.filter((t) => String(t.category || "") === bulkTagCategory);

  // 商品清單上方與下方共用的分頁列
  const renderPagination = () => {
    if (productTotal <= pageSize) return null;
    const totalPages = Math.max(1, Math.ceil(productTotal / pageSize));
    const goTo = (page: number) => {
      const target = Math.min(Math.max(page, 0), totalPages - 1);
      if (target !== productPage) fetchProducts(target, selectedProductL1);
    };
    // 頁碼視窗：第一頁、最後一頁，加上目前頁前後各 3 頁，中間以「…」省略
    const windowStart = Math.max(0, productPage - 3);
    const windowEnd = Math.min(totalPages - 1, productPage + 3);
    const pages: Array<number | "gap-start" | "gap-end"> = [];
    if (windowStart > 0) {
      pages.push(0);
      if (windowStart > 1) pages.push("gap-start");
    }
    for (let i = windowStart; i <= windowEnd; i += 1) pages.push(i);
    if (windowEnd < totalPages - 1) {
      if (windowEnd < totalPages - 2) pages.push("gap-end");
      pages.push(totalPages - 1);
    }
    const navBtn = "px-3 py-1 rounded-lg border border-border-light text-sm hover:bg-background-light disabled:opacity-50 disabled:hover:bg-transparent";
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary-light">
          共 {productTotal} 件商品，目前第 {productPage + 1} 頁 / 共 {totalPages} 頁
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => goTo(0)} disabled={productPage === 0} className={navBtn}>第一頁</button>
          <button onClick={() => goTo(productPage - 1)} disabled={productPage === 0} className={navBtn}>上一頁</button>
          {pages.map((p) =>
            typeof p === "number" ? (
              <button
                key={p}
                onClick={() => goTo(p)}
                aria-current={p === productPage ? "page" : undefined}
                className={
                  p === productPage
                    ? "min-w-9 px-2 py-1 rounded-lg border border-primary bg-primary text-white text-sm font-bold"
                    : "min-w-9 px-2 py-1 rounded-lg border border-border-light text-sm hover:bg-background-light"
                }
              >
                {p + 1}
              </button>
            ) : (
              <span key={p} className="px-1 text-sm text-text-secondary-light">…</span>
            )
          )}
          <button onClick={() => goTo(productPage + 1)} disabled={productPage >= totalPages - 1} className={navBtn}>下一頁</button>
          <button onClick={() => goTo(totalPages - 1)} disabled={productPage >= totalPages - 1} className={navBtn}>最後一頁</button>
          <form
            noValidate
            className="flex items-center gap-1 ml-2 text-sm text-text-secondary-light"
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem("jump") as HTMLInputElement | null;
              const n = Number(input?.value);
              if (!input || !Number.isInteger(n) || n < 1) return;
              // 超過最後一頁時前往最後一頁
              goTo(n - 1);
              input.value = "";
              input.blur();
            }}
          >
            跳至
            <input
              name="jump"
              aria-label={`跳至頁碼，共 ${totalPages} 頁`}
              placeholder={String(productPage + 1)}
              type="number"
              min={1}
              max={totalPages}
              className="w-16 px-2 py-1 rounded-lg border border-border-light bg-transparent text-sm text-center"
            />
            頁
            <button type="submit" className={`${navBtn} ml-1 text-text-primary-light`}>前往</button>
          </form>
        </div>
      </div>
    );
  };

  return (
    <div className="py-6 space-y-6">
      {/* L1 分類分頁標籤 */}
      <div className="flex gap-2 border-b border-border-light overflow-x-auto pb-2">
        <button
          onClick={() => {
            setSelectedProductL1(null);
            setProductPage(0);
            fetchProducts(0, null);
          }}
          className={`px-4 py-2 font-medium border-b-2 transition-colors whitespace-nowrap ${selectedProductL1 === null
            ? "border-primary text-primary"
            : "border-transparent text-text-secondary-light hover:text-text-primary-light"
            }`}
        >
          全部
        </button>
        {categories
          .filter((c) => c.level === 1)
          .sort((a, b) => a.sort - b.sort)
          .map((l1) => (
            <button
              key={l1.id}
              onClick={() => {
                setSelectedProductL1(l1.id);
                setProductPage(0);
                fetchProducts(0, l1.id);
              }}
              className={`px-4 py-2 font-medium border-b-2 transition-colors whitespace-nowrap ${selectedProductL1 === l1.id
                ? "border-primary text-primary"
                : "border-transparent text-text-secondary-light hover:text-text-primary-light"
                }`}
            >
              {l1.name}
            </button>
          ))}
      </div>

      {/* 搜尋欄 */}
      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          placeholder="搜尋商品代碼或名稱..."
          value={productSearch}
          onChange={(e) => setProductSearch(e.target.value)}
          onKeyDown={(e) => {
            // 中文輸入法選字時的 Enter 不送出搜尋
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              fetchProducts(0, selectedProductL1);
            }
          }}
          className="flex-1 min-w-56 rounded-lg border border-border-light bg-background-light px-4 py-2 text-sm"
        />
        <button
          onClick={() => fetchProducts(0, selectedProductL1)}
          className="px-4 py-2 rounded-lg bg-amber-500 text-white font-medium hover:bg-amber-600"
        >
          搜尋
        </button>
        <button
          onClick={openAddProduct}
          className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700"
        >
          新增商品
        </button>
        <button onClick={() => batchUpdateStatus('published')} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm hover:bg-emerald-700">批量上架</button>
        <button onClick={() => batchUpdateStatus('draft')} className="px-3 py-2 rounded-lg bg-amber-500 text-white text-sm hover:bg-amber-600">批量下架</button>
        <button onClick={batchStripVendorCode} className="px-3 py-2 rounded-lg bg-sky-600 text-white text-sm hover:bg-sky-700">移除品名編號</button>
        <button onClick={handleBackfillLongImages} disabled={backfillStatus !== null} className="px-3 py-2 rounded-lg bg-sky-600 text-white text-sm hover:bg-sky-700 disabled:opacity-60">{backfillStatus ?? "補抓長圖"}</button>
        <button onClick={batchDelete} className="px-3 py-2 rounded-lg bg-amber-500 text-white text-sm hover:bg-amber-600">批量刪除</button>
      </div>

      {/* 工具列：批量操作（集中） */}
      <div className="rounded-xl border border-border-light bg-card-light p-4 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-text-secondary-light">
            已選 {selectedProductIds.length} 項
            {selectedProductIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedProductIds([])}
                className="ml-2 rounded-md bg-amber-500 px-2 py-1 text-xs text-white hover:bg-amber-600"
              >
                - 移除
              </button>
            )}
          </p>
        </div>

        <div className="border-t border-border-light pt-4">
          <button
            type="button"
            onClick={() => setShowBulkCategoryPanel((v) => !v)}
            className="mb-2 flex w-full items-center justify-between rounded-lg border border-border-light bg-background-light px-3 py-2 text-left"
          >
            <span className="text-xs font-semibold text-text-secondary-light">批量更新分類</span>
            <span className="text-xs text-text-secondary-light">{showBulkCategoryPanel ? "收合" : "展開"}</span>
          </button>
          {showBulkCategoryPanel && <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 flex-1">
              <div>
                <label className="text-xs text-text-secondary-light">L1</label>
                <select
                  value={bulkCategoryL1Id ?? ""}
                  onChange={(e) => setBulkCategoryL1Id(e.target.value ? Number(e.target.value) : null)}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                >
                  <option value="">請選擇</option>
                  {categories
                    .filter((c) => c.level === 1)
                    .sort((a, b) => a.sort - b.sort)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-text-secondary-light">L2（可不選）</label>
                <select
                  value={bulkCategoryL2Id ?? ""}
                  onChange={(e) => setBulkCategoryL2Id(e.target.value ? Number(e.target.value) : null)}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                >
                  <option value="">未指定</option>
                  {categories
                    .filter((c) => c.level === 2)
                    .filter(
                      (l2) =>
                        !bulkCategoryL1Id ||
                        categoryRelations.some(
                          (r: any) => r.parent_category_id === bulkCategoryL1Id && r.child_category_id === l2.id
                        )
                    )
                    .sort((a, b) => a.sort - b.sort)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-text-secondary-light">L3（可不選）</label>
                <select
                  value={bulkCategoryL3Id ?? ""}
                  onChange={(e) => setBulkCategoryL3Id(e.target.value ? Number(e.target.value) : null)}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                >
                  <option value="">未指定</option>
                  {categories
                    .filter((c) => c.level === 3)
                    .filter(
                      (l3) =>
                        !bulkCategoryL2Id ||
                        categoryRelations.some(
                          (r: any) => r.parent_category_id === bulkCategoryL2Id && r.child_category_id === l3.id
                        )
                    )
                    .sort((a, b) => a.sort - b.sort)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <button
              onClick={batchUpdateCategory}
              disabled={bulkCategoryLoading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {bulkCategoryLoading ? "更新中..." : "批量更新分類"}
            </button>
          </div>}
        </div>

        <div className="border-t border-border-light pt-4">
          <div className="mb-2 text-xs font-semibold text-text-secondary-light">批量套用規格範本</div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 flex-1">
              <div>
                <select
                  value={bulkSpecTemplateId}
                  onChange={(e) => setBulkSpecTemplateId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                >
                  <option value="">請選擇規格範本</option>
                  {specTemplates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              onClick={batchApplySpecTemplate}
              disabled={bulkSpecTemplateLoading}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {bulkSpecTemplateLoading ? "套用中..." : "批量套用規格"}
            </button>
          </div>
        </div>

        <div className="border-t border-border-light pt-4">
          <div className="mb-2 text-xs font-semibold text-text-secondary-light">批量移除品牌/標籤</div>
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowBulkTagEditor((v) => !v)}
              className="rounded-lg bg-amber-500 px-3 py-2 text-sm text-white hover:bg-amber-600"
            >
              編輯標籤
            </button>
            {showBulkTagEditor && (
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 flex-1">
                  <div>
                    <label className="text-xs text-text-secondary-light">分類</label>
                    <select
                      value={bulkTagCategory}
                      onChange={(e) => {
                        setBulkTagCategory(e.target.value);
                        setBulkEditTagId(null);
                      }}
                      className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                    >
                      {tagCategoryOptions.map((cat) => (
                        <option key={cat.code} value={cat.code}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-text-secondary-light">標籤</label>
                    <select
                      value={bulkEditTagId ?? ""}
                      onChange={(e) => setBulkEditTagId(e.target.value ? Number(e.target.value) : null)}
                      className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                    >
                      <option value="">請選擇標籤</option>
                      {filteredBulkTags.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={batchApplyTag}
                    disabled={bulkTagActionLoading}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {bulkTagActionLoading ? "處理中..." : "儲存（全部套用）"}
                  </button>
                  <button
                    onClick={batchRemoveTag}
                    disabled={bulkTagActionLoading}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {bulkTagActionLoading ? "處理中..." : "移除標籤"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-danger/20 pt-4">
          <button
            type="button"
            onClick={() => setShowOldProductDeletePanel((v) => !v)}
            className="mb-2 flex w-full items-center justify-between rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-left"
          >
            <span className="text-xs font-semibold text-danger">舊商品刪除設置</span>
            <span className="text-xs text-danger">{showOldProductDeletePanel ? "收合" : "展開"}</span>
          </button>
          {showOldProductDeletePanel && <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 flex-1">
              <div>
                <label className="text-xs text-text-secondary-light">超過 X 天（created_at）</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={bulkDeleteDays}
                  onChange={(e) => setBulkDeleteDays(Math.max(1, Math.floor(Number(e.target.value || 1))))}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-text-secondary-light">條件模式</label>
                <select
                  value={bulkDeleteMode}
                  onChange={(e) => setBulkDeleteMode((e.target.value === "and" ? "and" : "or") as "or" | "and")}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                >
                  <option value="or">OR（任一條件）</option>
                  <option value="and">AND（同時符合）</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-text-secondary-light">L1 分類（可不選）</label>
                <select
                  value={bulkDeleteL1Id ?? ""}
                  onChange={(e) => setBulkDeleteL1Id(e.target.value ? Number(e.target.value) : null)}
                  className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                >
                  <option value="">未指定</option>
                  {categories
                    .filter((c) => c.level === 1)
                    .sort((a, b) => a.sort - b.sort)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <button
              onClick={conditionalHardDelete}
              disabled={bulkDeleteLoading}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {bulkDeleteLoading ? "刪除中..." : "條件硬刪除"}
            </button>
          </div>}
        </div>
      </div>

      {renderPagination()}

      {/* 商品表格 */}
      <div className="rounded-xl border border-border-light bg-card-light overflow-hidden">
        <table className="w-full">
          <thead className="bg-background-light border-b border-border-light">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">
                <input type="checkbox" checked={selectedProductIds.length === products.length && products.length > 0} onChange={toggleSelectAll} />
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">縮圖</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">商品代碼</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">商品名稱</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">品牌/標籤</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">零售價</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">批發價</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">狀態</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-text-primary-light">操作</th>
            </tr>
          </thead>
          <tbody>
            {productsLoading ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-text-secondary-light">
                  載入中...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-text-secondary-light">
                  暫無商品
                </td>
              </tr>
            ) : (
              products.map((product) => {
                const brandTag = product.tags?.find((t) => t.category === 'A1');
                const otherTags = product.tags?.filter((t) => t.category !== 'A1').slice(0, 2) || [];
                const categoryMap = new Map(
                  categories.map((c) => [c.id, c] as const)
                );
                const productCategories = (product.category_ids || [])
                  .map((id) => categoryMap.get(id))
                  .filter(Boolean) as Category[];
                const l1Name = productCategories.find((c) => c.level === 1)?.name || "-";
                const l2Name = productCategories.find((c) => c.level === 2)?.name || "-";
                const l3Name = productCategories.filter((c) => c.level === 3).map((c) => c.name).join("、") || "-";
                return (
                  <tr key={product.id} className="border-b border-border-light hover:bg-background-light">
                    <td className="px-4 py-3 text-sm"><input type="checkbox" checked={selectedProductIds.includes(product.id)} onChange={() => toggleSelectOne(product.id)} /></td>
                    <td className="px-4 py-3">
                      <div className="w-12 h-12 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                        {product.cover_image_url ? (
                          <img src={product.cover_image_url} alt={product.sku} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">無圖</div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-text-primary-light">
                      <a
                        href={`/products/${product.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="另開視窗檢視前台商品頁"
                        className="text-primary hover:underline"
                      >
                        {product.sku}
                      </a>
                    </td>
                    <td className="px-4 py-3 text-sm text-text-primary-light max-w-[200px]">
                      <div className="line-clamp-2">{product.title_zh || product.title_original || '-'}</div>
                      <div className="mt-1 text-xs text-text-secondary-light">
                        {`L1: ${l1Name} / L2: ${l2Name} / L3: ${l3Name}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex flex-col gap-1">
                        {brandTag && (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-[#FFF8E1] text-[#F59E0B] text-xs font-medium border border-[#F59E0B]/20 whitespace-nowrap">
                            {brandTag.name}
                          </span>
                        )}
                        {otherTags.map((t) => (
                          <span key={t.id} className="inline-block px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 text-xs whitespace-nowrap">
                            {t.name}
                          </span>
                        ))}
                        {!brandTag && otherTags.length === 0 && <span className="text-gray-400 text-xs">-</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-text-primary-light">NT${Number(product.retail_price_twd || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-text-primary-light">NT${Number(product.wholesale_price_twd || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${product.status === 'published'
                        ? "bg-success/20 text-success"
                        : "bg-danger/20 text-danger"
                        }`}>
                        {product.status === 'published' ? "上架" : "草稿"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex gap-3">
                        <button className="text-primary hover:underline" onClick={() => openEditProduct(product)}>編輯</button>
                        <button className="text-danger hover:underline" onClick={() => deleteProduct(product.id)}>刪除</button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 編輯商品 Modal */}
      {showProductEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-xl rounded-xl border border-border-light bg-card-light p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-text-primary-light">{editingProduct ? "編輯商品" : "新增商品"}</h3>
              <button onClick={() => setShowProductEdit(false)} className="text-text-secondary-light">關閉</button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4">
              <div>
                <label className="text-sm text-text-secondary-light">SKU</label>
                <input value={productEditForm.sku} onChange={(e) => setProductEditForm({ ...productEditForm, sku: e.target.value })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-sm text-text-secondary-light">商品名稱 (中文)</label>
                <div className="flex gap-2">
                  <input value={productEditForm.title_zh} onChange={(e) => setProductEditForm({ ...productEditForm, title_zh: e.target.value })} className="mt-1 flex-1 rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm" />
                  <button 
                    onClick={() => handleTranslate("title")} 
                    disabled={isTranslating || !getTranslateSourceText("title")}
                    className="mt-1 px-3 rounded-lg border border-primary text-primary text-xs hover:bg-primary/10 disabled:opacity-50"
                  >
                    翻譯
                  </button>
                </div>
              </div>
              <div>
                <label className="text-sm text-text-secondary-light">商品名稱 (原文)</label>
                <input value={productEditForm.title_original} onChange={(e) => setProductEditForm({ ...productEditForm, title_original: e.target.value })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-sm text-text-secondary-light">商品描述 (中文)</label>
                <div className="flex flex-col gap-2">
                  <textarea value={productEditForm.desc_zh} onChange={(e) => setProductEditForm({ ...productEditForm, desc_zh: e.target.value })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm min-h-20" />
                  <button 
                    onClick={() => handleTranslate("description")} 
                    disabled={isTranslating || !getTranslateSourceText("description")}
                    className="self-end px-3 py-1 rounded-lg border border-primary text-primary text-xs hover:bg-primary/10 disabled:opacity-50"
                  >
                    從原文翻譯
                  </button>
                </div>
              </div>
              <div>
                <label className="text-sm text-text-secondary-light">商品描述 (原文)</label>
                <textarea value={productEditForm.desc_original} onChange={(e) => setProductEditForm({ ...productEditForm, desc_original: e.target.value })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm min-h-20" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-text-primary-light">價格設定 (台幣整數)</label>
                  <button
                    type="button"
                    onClick={recalculateEditPrices}
                    className="px-3 py-1 text-xs bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
                  >
                    重新計算 (+25%/+35%)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-sm text-text-secondary-light">成本 (TWD)</label>
                    <input type="number" step={1} min={0} value={productEditForm.cost_twd} onChange={(e) => setProductEditForm({ ...productEditForm, cost_twd: Math.max(0, Math.floor(Number(e.target.value || 0))) })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-sm text-text-secondary-light">批發價 (+25%)</label>
                    <input type="number" step={1} min={0} value={productEditForm.wholesale_price_twd} onChange={(e) => setProductEditForm({ ...productEditForm, wholesale_price_twd: Math.max(0, Math.floor(Number(e.target.value || 0))) })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="text-sm text-text-secondary-light">零售價 (+35%)</label>
                    <input type="number" step={1} min={0} value={productEditForm.retail_price_twd} onChange={(e) => setProductEditForm({ ...productEditForm, retail_price_twd: Math.max(0, Math.floor(Number(e.target.value || 0))) })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm" />
                  </div>
                </div>
                <div className="mt-1 text-xs text-text-secondary-light">
                  預設：批發價 = 成本 × 1.25，零售價 = 成本 × 1.35，可手動調整
                </div>
              </div>

              {/* 規格與變體管理 */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-text-primary-light">規格設定 (顏色/尺寸等)</label>
                  <div className="flex items-center gap-3">
                    {specTemplates.length > 0 && (
                      <select
                        onChange={(e) => {
                          const template = specTemplates.find(t => t.id === e.target.value);
                          if (template) {
                            setSpecs(JSON.parse(JSON.stringify(template.specs)));
                            generateVariants(template.specs);
                          }
                          e.target.value = "";
                        }}
                        className="text-xs border border-border-light rounded px-2 py-1 text-text-secondary-light"
                        defaultValue=""
                      >
                        <option value="" disabled>套用範本...</option>
                        {specTemplates.map(t => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={addSpec}
                      className="text-xs text-primary hover:underline"
                    >
                      + 新增規格
                    </button>
                  </div>
                </div>
                <div className="space-y-3">
                  {specs.map((spec, idx) => (
                    <div key={idx} className="p-3 border border-border-light rounded-lg bg-background-light">
                      <div className="flex items-center gap-2 mb-2">
                        <input
                          placeholder="規格名稱 (例: 顏色)"
                          value={spec.name}
                          onChange={(e) => updateSpecName(idx, e.target.value)}
                          className="flex-1 rounded border border-border-light px-2 py-1 text-sm"
                        />
                        <button onClick={() => removeSpec(idx)} className="text-text-secondary-light hover:text-red-500">
                          <span className="material-symbols-outlined text-lg">delete</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {spec.values.map((val, vIdx) => (
                          <div key={vIdx} className="flex items-center gap-1 bg-white border border-border-light rounded px-2 py-1">
                            <span className="text-sm">{val}</span>
                            <button onClick={() => removeSpecValue(idx, vIdx)} className="text-text-secondary-light hover:text-red-500">
                              <span className="material-symbols-outlined text-sm">close</span>
                            </button>
                          </div>
                        ))}
                        <input
                          placeholder="+ 值 (Enter新增)"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addSpecValue(idx, e.currentTarget.value);
                              e.currentTarget.value = "";
                            }
                          }}
                          className="w-24 rounded border border-border-light px-2 py-1 text-sm"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {specs.length > 0 && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => generateVariants(specs)}
                      className="w-full py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200"
                    >
                      (重)生成變體列表
                    </button>
                  </div>
                )}
                {variants.length > 0 && (
                  <div className="mt-3 space-y-2 max-h-60 overflow-y-auto">
                    <div className="flex text-xs font-bold text-text-secondary-light px-2 mb-1">
                      <div className="w-1/3">規格組合</div>
                      <div className="w-20 px-2">價格</div>
                      <div className="w-16 px-2">庫存</div>
                      <div className="flex-1 px-2">SKU</div>
                    </div>
                    {variants.map((v, vIdx) => (
                      <div key={v.id || vIdx} className="flex items-center gap-2 p-2 border border-border-light rounded bg-white text-sm">
                        <div className="w-1/3 truncate font-medium" title={Object.values(v.options).join("/")}>
                          {Object.values(v.options).join("/")}
                        </div>
                        <input
                          type="number"
                          placeholder="價格"
                          value={v.price}
                          onChange={(e) => updateVariant(vIdx, "price", Number(e.target.value))}
                          className="w-20 rounded border border-border-light px-2 py-1"
                        />
                        <input
                          type="number"
                          placeholder="庫存"
                          value={v.stock}
                          onChange={(e) => updateVariant(vIdx, "stock", Number(e.target.value))}
                          className="w-16 rounded border border-border-light px-2 py-1"
                        />
                        <input
                          placeholder="SKU"
                          value={v.sku}
                          onChange={(e) => updateVariant(vIdx, "sku", e.target.value)}
                          className="flex-1 rounded border border-border-light px-2 py-1"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm text-text-secondary-light">L1</label>
                  <select
                    value={productEditForm.l1Id ?? ""}
                    onChange={(e) =>
                      setProductEditForm({
                        ...productEditForm,
                        l1Id: e.target.value ? Number(e.target.value) : null,
                        l2Id: null,
                        l3Ids: [],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                  >
                    <option value="">未選擇</option>
                    {categories
                      .filter((c) => c.level === 1)
                      .sort((a, b) => a.sort - b.sort)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-text-secondary-light">L2</label>
                  <select
                    value={productEditForm.l2Id ?? ""}
                    onChange={(e) =>
                      setProductEditForm({
                        ...productEditForm,
                        l2Id: e.target.value ? Number(e.target.value) : null,
                        l3Ids: [],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm"
                  >
                    <option value="">未選擇</option>
                    {categories
                      .filter((c) => c.level === 2)
                      .filter(
                        (l2) =>
                          !productEditForm.l1Id ||
                          categoryRelations.some(
                            (r: any) =>
                              r.parent_category_id === productEditForm.l1Id &&
                              r.child_category_id === l2.id
                          )
                      )
                      .sort((a, b) => a.sort - b.sort)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-sm text-text-secondary-light">
                  L3（可多選{productEditForm.l3Ids.length > 0 ? `，已選 ${productEditForm.l3Ids.length}` : ""}）
                </label>
                {(() => {
                  const l3Options = categories
                    .filter((c) => c.level === 3)
                    .filter((l3) =>
                      productEditForm.l3Ids.includes(l3.id) ||
                      (productEditForm.l2Id !== null &&
                        categoryRelations.some(
                          (r: any) => r.parent_category_id === productEditForm.l2Id && r.child_category_id === l3.id
                        ))
                    )
                    .sort((a, b) => a.sort - b.sort);
                  if (!productEditForm.l2Id && l3Options.length === 0) {
                    return <p className="mt-1 text-sm text-text-secondary-light">請先選擇 L2</p>;
                  }
                  if (l3Options.length === 0) {
                    return <p className="mt-1 text-sm text-text-secondary-light">此 L2 底下沒有 L3 分類</p>;
                  }
                  return (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {l3Options.map((c) => {
                        const checked = productEditForm.l3Ids.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            aria-pressed={checked}
                            onClick={() =>
                              setProductEditForm((prev) => ({
                                ...prev,
                                l3Ids: checked ? prev.l3Ids.filter((id) => id !== c.id) : [...prev.l3Ids, c.id],
                              }))
                            }
                            className={
                              checked
                                ? "px-3 py-1.5 rounded-lg border border-primary bg-primary text-white text-sm font-bold"
                                : "px-3 py-1.5 rounded-lg border border-border-light bg-background-light text-sm text-text-primary-light hover:border-primary/40"
                            }
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-text-primary-light">標籤（可多選）</label>
                  <input
                    type="text"
                    placeholder="搜尋標籤..."
                    value={tagSearchTerm}
                    onChange={(e) => setTagSearchTerm(e.target.value)}
                    className="text-xs px-2 py-1 rounded border border-border-light bg-background-light"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-h-60 overflow-y-auto border border-border-light rounded-lg p-2 bg-background-light">
                  <div>
                    <div className="text-xs font-bold text-text-secondary-light mb-2 sticky top-0 bg-background-light py-1 z-10 border-b border-border-light">品牌分類 (A1)</div>
                    <div className="space-y-1">
                      {tags
                        .filter(
                          (t: any) =>
                            t.category === "A1" &&
                            (String(t.name || "")
                              .toLowerCase()
                              .includes(tagSearchTerm.toLowerCase()) ||
                              String(t.slug || "")
                                .toLowerCase()
                                .includes(tagSearchTerm.toLowerCase()))
                        )
                        .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0))
                        .map((tag: any) => (
                          <label key={tag.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-card-light cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedTagIds.includes(tag.id)}
                              onChange={(e) => {
                                setSelectedTagIds((prev) =>
                                  e.target.checked
                                    ? [...prev, tag.id]
                                    : prev.filter((id) => id !== tag.id)
                                );
                              }}
                              className="rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            <span className="text-sm text-text-primary-light">{tag.name}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-text-secondary-light mb-2 sticky top-0 bg-background-light py-1 z-10 border-b border-border-light">商品屬性 (A2)</div>
                    <div className="space-y-1">
                      {tags
                        .filter(
                          (t: any) =>
                            (!t.category || t.category === "A2") &&
                            (String(t.name || "")
                              .toLowerCase()
                              .includes(tagSearchTerm.toLowerCase()) ||
                              String(t.slug || "")
                                .toLowerCase()
                                .includes(tagSearchTerm.toLowerCase()))
                        )
                        .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0))
                        .map((tag: any) => (
                          <label key={tag.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-card-light cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedTagIds.includes(tag.id)}
                              onChange={(e) => {
                                setSelectedTagIds((prev) =>
                                  e.target.checked
                                    ? [...prev, tag.id]
                                    : prev.filter((id) => id !== tag.id)
                                );
                              }}
                              className="rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            <span className="text-sm text-text-primary-light">{tag.name}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-text-secondary-light mb-2 sticky top-0 bg-background-light py-1 z-10 border-b border-border-light">活動分類 (A3)</div>
                    <div className="space-y-1">
                      {tags
                        .filter(
                          (t: any) =>
                            t.category === "A3" &&
                            (String(t.name || "")
                              .toLowerCase()
                              .includes(tagSearchTerm.toLowerCase()) ||
                              String(t.slug || "")
                                .toLowerCase()
                                .includes(tagSearchTerm.toLowerCase()))
                        )
                        .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0))
                        .map((tag: any) => (
                          <label key={tag.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-card-light cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedTagIds.includes(tag.id)}
                              onChange={(e) => {
                                setSelectedTagIds((prev) =>
                                  e.target.checked
                                    ? [...prev, tag.id]
                                    : prev.filter((id) => id !== tag.id)
                                );
                              }}
                              className="rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            <span className="text-sm text-text-primary-light">{tag.name}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* 圖片管理 */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                  <label className="text-sm font-medium text-text-primary-light">商品圖片管理</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="relative cursor-pointer inline-flex items-center gap-2 px-3 py-1 rounded-lg border-2 border-dashed border-border-light hover:bg-background-light focus-within:border-primary transition-colors">
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        onChange={async (e) => {
                          const input = e.currentTarget;
                          await handleUploadImages(input.files);
                          input.value = ""; // 清空後才能重選同一個檔案
                        }}
                        disabled={isUploading}
                      />
                      <span className="material-symbols-outlined text-text-secondary-light text-sm">add_photo_alternate</span>
                      <span className="text-xs text-text-secondary-light">{isUploading ? "上傳中..." : "新增圖片"}</span>
                    </label>
                    <label className="relative cursor-pointer inline-flex items-center gap-2 px-3 py-1 rounded-lg border-2 border-dashed border-border-light hover:bg-background-light focus-within:border-primary transition-colors">
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        onChange={async (e) => {
                          const input = e.currentTarget;
                          await handleUploadImages(input.files, true);
                          input.value = ""; // 清空後才能重選同一個檔案
                        }}
                        disabled={isUploading}
                      />
                      <span className="material-symbols-outlined text-text-secondary-light text-sm">splitscreen</span>
                      <span className="text-xs text-text-secondary-light">{isUploading ? "上傳中..." : "新增長圖"}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowImageUrlInput((prev) => !prev)}
                      className="px-3 py-1 rounded-lg border border-border-light text-xs text-text-primary-light hover:bg-background-light"
                    >
                      貼上圖片連結
                    </button>
                    <button
                      type="button"
                      onClick={() => imageJsonInputRef.current?.click()}
                      className="px-3 py-1 rounded-lg border border-border-light text-xs text-text-primary-light hover:bg-background-light"
                    >
                      匯入 JSON
                    </button>
                    <input
                      ref={imageJsonInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => handleImageJsonFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>
                {showImageUrlInput && (
                  <div className="mb-3 space-y-2">
                    <textarea
                      value={imageUrlText}
                      onChange={(e) => setImageUrlText(e.target.value)}
                      placeholder="可貼上多行圖片 URL，或整段含有 images 陣列的 JSON 內容 (例：kidsvillage_tab_10_20251130.json)"
                      className="w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm min-h-28"
                    />
                    <div className="flex items-center justify-between text-xs text-text-secondary-light">
                      <span>系統會自動去除重複並轉為 HTTPS。</span>
                      <button
                        type="button"
                        onClick={handleAddImageUrls}
                        className="px-3 py-1 rounded-lg bg-primary text-white"
                      >
                        加入圖片
                      </button>
                    </div>
                  </div>
                )}

                <p className="mb-2 text-xs text-text-secondary-light">
                  長圖會設為「描述圖」，完整顯示在商品頁的產品描述區。
                </p>
                {productEditForm.images.length > 0 && productEditForm.images[0].is_product === false && (
                  <p role="status" className="mb-2 text-xs font-medium text-red-600">
                    第一張圖是列表封面，請將一張「商品圖」移到最上方。
                  </p>
                )}

                <div className="space-y-3 max-h-60 overflow-y-auto">
                  {productEditForm.images.map((img, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3 border border-border-light rounded-lg bg-background-light">
                      <img src={ensureHttps(img.url)} alt="" className="w-16 h-16 object-cover border border-border-light rounded-md shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={img.is_product}
                              onChange={(e) => {
                                const newImages = [...productEditForm.images];
                                newImages[idx] = { ...newImages[idx], is_product: e.target.checked };
                                setProductEditForm({ ...productEditForm, images: newImages });
                              }}
                              className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            <span className="text-sm text-text-primary-light">商品圖</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={img.is_description}
                              onChange={(e) => {
                                const newImages = [...productEditForm.images];
                                newImages[idx] = { ...newImages[idx], is_description: e.target.checked };
                                setProductEditForm({ ...productEditForm, images: newImages });
                              }}
                              className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            <span className="text-sm text-text-primary-light">描述圖</span>
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-text-secondary-light">排序: {img.sort}</span>
                          <div className="flex gap-1">
                            <button
                              className="p-1 hover:bg-gray-100 rounded text-text-secondary-light"
                              onClick={() => {
                                if (idx > 0) {
                                  const newImages = [...productEditForm.images];
                                  [newImages[idx - 1], newImages[idx]] = [newImages[idx], newImages[idx - 1]];
                                  // Update sort values
                                  newImages.forEach((img, i) => img.sort = i);
                                  setProductEditForm({ ...productEditForm, images: newImages });
                                }
                              }}
                              disabled={idx === 0}
                            >
                              <span className="material-symbols-outlined text-sm">arrow_upward</span>
                            </button>
                            <button
                              className="p-1 hover:bg-gray-100 rounded text-text-secondary-light"
                              onClick={() => {
                                if (idx < productEditForm.images.length - 1) {
                                  const newImages = [...productEditForm.images];
                                  [newImages[idx], newImages[idx + 1]] = [newImages[idx + 1], newImages[idx]];
                                  // Update sort values
                                  newImages.forEach((img, i) => img.sort = i);
                                  setProductEditForm({ ...productEditForm, images: newImages });
                                }
                              }}
                              disabled={idx === productEditForm.images.length - 1}
                            >
                              <span className="material-symbols-outlined text-sm">arrow_downward</span>
                            </button>
                            <button
                              className="p-1 hover:bg-red-100 rounded text-red-500"
                              onClick={() => {
                                const newImages = productEditForm.images.filter((_, i) => i !== idx);
                                // Update sort values
                                newImages.forEach((img, i) => img.sort = i);
                                setProductEditForm({ ...productEditForm, images: newImages });
                              }}
                            >
                              <span className="material-symbols-outlined text-sm">delete</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                  {productEditForm.images.length === 0 && (
                    <div className="text-sm text-text-secondary-light text-center py-4">此商品無圖片</div>
                  )}
                </div>
              </div>

              <div>
                <label className="text-sm text-text-secondary-light">狀態</label>
                <select value={productEditForm.status} onChange={(e) => setProductEditForm({ ...productEditForm, status: e.target.value as "draft" | "published" })} className="mt-1 w-full rounded-lg border border-border-light bg-background-light px-3 py-2 text-sm">
                  <option value="published">上架</option>
                  <option value="draft">草稿</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setShowProductEdit(false)} className="px-4 py-2 rounded-lg border border-border-light text-sm">取消</button>
              <button onClick={saveEditProduct} className="px-4 py-2 rounded-lg bg-primary text-white text-sm">保存</button>
            </div>
          </div>
        </div>
      )}

      {renderPagination()}
    </div>
  );
}
