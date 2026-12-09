interface CategoryIconProps {
  icon?: string | null;
  /** 國旗與圖標共用的樣式，通常只放字級 */
  className?: string;
  /** 只套用在 Material Symbols 圖標的樣式，例如顏色 */
  symbolClassName?: string;
}

/** 顯示分類圖標：Material Symbols 名稱以圖標字型顯示，其餘（國旗 emoji）以文字顯示。 */
export default function CategoryIcon({ icon, className = "", symbolClassName = "" }: CategoryIconProps) {
  if (!icon) return null;
  const isSymbol = /^[a-z0-9_]+$/.test(icon);
  return (
    <span aria-hidden="true" className={`${isSymbol ? `material-symbols-outlined ${symbolClassName}` : ""} ${className}`}>
      {icon}
    </span>
  );
}
