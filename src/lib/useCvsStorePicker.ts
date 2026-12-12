"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  buildCvsMapUrl,
  CVS_MESSAGE_TYPE,
  CVS_SAME_TAB_KEY,
  CVS_STORE_STORAGE_KEY,
  CvsStore,
  parseCvsStore,
} from "@/lib/shipping";

/**
 * 7-11 電子地圖選店。選完門市時呼叫 onStore：
 * 新視窗以 postMessage 回傳；瀏覽器擋彈出視窗時改在同分頁開啟，選完導回目前頁面並由 localStorage 帶回。
 * beforeSameTab：同分頁跳轉前呼叫，可在此暫存表單內容。
 */
export function useCvsStorePicker(onStore: (store: CvsStore) => void, beforeSameTab?: () => void) {
  const onStoreRef = useRef(onStore);
  const beforeRef = useRef(beforeSameTab);
  useEffect(() => {
    onStoreRef.current = onStore;
    beforeRef.current = beforeSameTab;
  });

  useEffect(() => {
    const apply = (raw: unknown) => {
      const store = parseCvsStore(raw as CvsStore);
      if (store) onStoreRef.current(store);
    };
    const takeStored = () => {
      try {
        const raw = window.localStorage.getItem(CVS_STORE_STORAGE_KEY);
        if (!raw) return;
        window.localStorage.removeItem(CVS_STORE_STORAGE_KEY);
        apply(JSON.parse(raw));
      } catch {
        // ignore
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === CVS_MESSAGE_TYPE) apply(e.data.store);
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

  return useCallback(() => {
    const mapUrl = buildCvsMapUrl(`${window.location.origin}/api/cvs-map/callback`);
    const popup = window.open(mapUrl, "lsx_cvs_map", "width=1000,height=720");
    if (!popup) {
      beforeRef.current?.();
      window.sessionStorage.setItem(CVS_SAME_TAB_KEY, `${window.location.pathname}${window.location.search}`);
      window.location.href = mapUrl;
    }
  }, []);
}
