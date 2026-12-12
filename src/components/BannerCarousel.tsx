"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface Banner {
  id: number;
  image_url: string;
  title?: string;
  description?: string;
  link_url?: string;
  sort: number;
  active: boolean;
}

interface BannerCarouselProps {
  type: "index" | "products";
  className?: string;
}

const cloudinaryUploadPath = /^(?:https?:)?\/\/res\.cloudinary\.com\/[^?#]*?\/image\/upload\//i;

function getBannerSrcSet(url: string) {
  if (!cloudinaryUploadPath.test(url)) return undefined;

  return [960, 1440, 1920, 2560]
    .map((width) => `${url.replace(cloudinaryUploadPath, `$&f_auto,q_auto:best,c_limit,w_${width}/`)} ${width}w`)
    .join(", ");
}

export default function BannerCarousel({ type, className = "" }: BannerCarouselProps) {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [carouselInterval, setCarouselInterval] = useState(5);
  const [loading, setLoading] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const aspectClass = type === "index" ? "aspect-[2/1]" : "aspect-[3/1]";
  const hasControls = banners.length > 1;

  // 獲取橫幅資料
  const fetchBanners = async () => {
    try {
      const endpoint = type === "index" ? "/api/banners/index" : "/api/banners/products";
      const res = await fetch(`${endpoint}?active=true`);
      if (res.ok) {
        const data = await res.json();
        setBanners(data.data || []);
      } else {
        console.error("Failed to fetch banners:", res.status, res.statusText);
        // 如果沒有橫幅資料，設置一個預設橫幅
        if (type === "index") {
          setBanners([{
            id: 0,
            image_url: "https://lh3.googleusercontent.com/aida-public/AB6AXuB9h8q2R6rrIzVaGdFUFVhWKZISeTfjaafGAExcbhGU6Xxnmo5mM2xGIC80bRtWdJ6cV3ls5iFeim4pyNR3Tu2T6qz0IADVlj1Or-X-ylogBm5t2GdwfKQ2gV54baigw6PbVYyk5noMbC8FoEJcDICg3ISrV7IDjW38QYecmgtpITA3hKZUOHtxri0jyqQlodNWNuqfMxevR3QzcqDCXw7zQqB2e_kWEeoS-diStfDpjuZ8PqfQ9LlqDs8_8seD1A1FgNR-dV3spfP6",
            title: "LshWholesale：您的全球採購夥伴",
            description: "來自韓國、日本和泰國的正品批發商品。",
            link_url: "/products",
            sort: 0,
            active: true
          }]);
        } else {
          setBanners([{
            id: 0,
            image_url: "https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?q=80&w=1200&auto=format&fit=crop",
            sort: 0,
            active: true
          }]);
        }
      }
    } catch (error) {
      console.error("Failed to fetch banners:", error);
      // 設置預設橫幅
      if (type === "index") {
        setBanners([{
          id: 0,
          image_url: "https://lh3.googleusercontent.com/aida-public/AB6AXuB9h8q2R6rrIzVaGdFUFVhWKZISeTfjaafGAExcbhGU6Xxnmo5mM2xGIC80bRtWdJ6cV3ls5iFeim4pyNR3Tu2T6qz0IADVlj1Or-X-ylogBm5t2GdwfKQ2gV54baigw6PbVYyk5noMbC8FoEJcDICg3ISrV7IDjW38QYecmgtpITA3hKZUOHtxri0jyqQlodNWNuqfMxevR3QzcqDCXw7zQqB2e_kWEeoS-diStfDpjuZ8PqfQ9LlqDs8_8seD1A1FgNR-dV3spfP6",
          title: "LshWholesale：您的全球採購夥伴",
          description: "來自韓國、日本和泰國的正品批發商品。",
          link_url: "/products",
          sort: 0,
          active: true
        }]);
      }
    } finally {
      setLoading(false);
    }
  };

  // 獲取輪播設定
  const fetchSettings = async () => {
    try {
      const pageType = type === "index" ? "index" : "products";
      const res = await fetch(`/api/banner-settings?page_type=${pageType}`);
      if (res.ok) {
        const data = await res.json();
        setCarouselInterval(data.data?.carousel_interval || 5);
      }
    } catch (error) {
      console.error("Failed to fetch banner settings:", error);
    }
  };

  useEffect(() => {
    fetchBanners();
    fetchSettings();
  }, [type]);

  // 自動輪播
  useEffect(() => {
    if (!hasControls || isHovered || hasFocus) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % banners.length);
    }, carouselInterval * 1000);

    return () => clearInterval(timer);
  }, [banners.length, carouselInterval, hasControls, hasFocus, isHovered]);

  // 手動切換
  const goToSlide = (index: number) => {
    setCurrentIndex(index);
  };

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + banners.length) % banners.length);
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % banners.length);
  };

  if (loading) {
    return (
      <div className={`flex w-full items-center justify-center bg-gray-200 text-gray-400 motion-safe:animate-pulse ${aspectClass} ${className}`}>
        載入中...
      </div>
    );
  }

  if (banners.length === 0) {
    return null; // 沒有橫幅時不顯示
  }

  return (
    <div
      className={`relative isolate w-full overflow-hidden ${aspectClass} ${className}`}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setIsHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setIsHovered(false);
      }}
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) setHasFocus(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false);
      }}
    >
      {banners.map((banner, index) => {
        const isActive = index === currentIndex;
        const srcSet = getBannerSrcSet(banner.image_url);
        const content = (
          <>
            <img
              src={banner.image_url}
              srcSet={srcSet}
              sizes={srcSet ? "(min-width: 1280px) 1280px, 100vw" : undefined}
              alt={banner.title || `LshWholesale 橫幅 ${index + 1}`}
              loading={index === 0 ? "eager" : "lazy"}
              fetchPriority={index === 0 ? "high" : undefined}
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            {(banner.title || banner.description) && (
              <>
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-[rgba(0,0,0,0.55)] to-transparent" />
                <div className={`absolute inset-x-0 bottom-0 ${hasControls ? "px-12 pb-6 sm:px-16 sm:pb-9 lg:px-20" : "px-4 pb-3 sm:px-8 sm:pb-6 lg:px-12"}`}>
                  <div className="max-w-2xl space-y-1 sm:space-y-3">
                    {banner.title && (
                      <h2 className={`font-black leading-tight tracking-[-0.033em] text-xl text-white sm:text-3xl lg:text-4xl ${type === "index" ? "line-clamp-2" : "line-clamp-1 sm:line-clamp-2"}`}>
                        {banner.title}
                      </h2>
                    )}
                    {banner.description && (
                      <p className={`line-clamp-1 text-sm leading-tight text-gray-100 sm:line-clamp-2 sm:text-base ${type === "index" ? "min-[360px]:line-clamp-2" : ""}`}>
                        {banner.description}
                      </p>
                    )}
                    {type === "index" && banner.link_url && (
                      <span className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white group-hover:bg-primary/90 motion-safe:transition-colors sm:px-6 sm:py-3 sm:text-base">
                        了解更多
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        );

        return (
          <div
            key={banner.id}
            className={`absolute inset-0 transition-opacity duration-[600ms] ease-out motion-reduce:transition-none ${isActive ? "z-10 opacity-100" : "pointer-events-none opacity-0"}`}
            aria-hidden={!isActive}
            inert={!isActive}
          >
            {banner.link_url ? (
              <Link
                href={banner.link_url}
                prefetch={isActive ? undefined : false}
                className="group absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
              >
                {content}
              </Link>
            ) : content}
          </div>
        );
      })}

      {/* 導航箭頭 */}
      {hasControls && (
        <>
          <button
            type="button"
            onClick={goToPrevious}
            className="absolute left-2 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/50 motion-safe:transition-colors sm:left-4"
            aria-label="上一張"
          >
            <span className="material-symbols-outlined">chevron_left</span>
          </button>
          <button
            type="button"
            onClick={goToNext}
            className="absolute right-2 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/50 motion-safe:transition-colors sm:right-4"
            aria-label="下一張"
          >
            <span className="material-symbols-outlined">chevron_right</span>
          </button>
        </>
      )}

      {/* 指示點 */}
      {hasControls && (
        <div className="absolute bottom-0 left-1/2 z-20 flex -translate-x-1/2 sm:bottom-2">
          {banners.map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => goToSlide(index)}
              className="group px-2 py-2"
              aria-label={`切換到第 ${index + 1} 張`}
              aria-current={index === currentIndex ? "true" : undefined}
            >
              <span className={`block h-2 rounded-full shadow-sm shadow-black/60 motion-safe:transition-colors ${index === currentIndex ? "w-6 bg-white" : "w-2 bg-white/50 group-hover:bg-white/75"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
