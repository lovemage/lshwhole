interface CategoryIconProps {
  icon?: string | null;
  /** 所有圖標共用的樣式，通常只放字級；自訂圖片的大小也跟著字級 */
  className?: string;
  /** 只套用在 Material Symbols 圖標的樣式，例如顏色 */
  symbolClassName?: string;
}

/** 自訂圖標存的是圖片網址 */
export const isImageIcon = (icon?: string | null) => !!icon && /^https?:\/\//.test(icon);

/** 顯示分類圖標：圖片網址顯示為圖片，Material Symbols 名稱以圖標字型顯示，其餘（國旗 emoji）以文字顯示。 */
export default function CategoryIcon({ icon, className = "", symbolClassName = "" }: CategoryIconProps) {
  if (!icon) return null;
  if (isImageIcon(icon)) {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center ${className}`}>
        <img src={icon} alt="" className="h-[1.25em] w-[1.25em] max-w-none object-contain" />
      </span>
    );
  }
  const isSymbol = /^[a-z0-9_]+$/.test(icon);
  return (
    <span aria-hidden="true" className={`${isSymbol ? `material-symbols-outlined ${symbolClassName}` : ""} ${className}`}>
      {icon}
    </span>
  );
}
