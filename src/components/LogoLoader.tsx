import styles from "./LogoLoader.module.css";

// public/logo/5.png 的原始尺寸與各字形外框（x0, y0, x1, y1，含少量留白）
const SRC = "/logo/5.png";
const W = 600;
const H = 977;
const PAD = 4;

type Box = [number, number, number, number];

const LETTERS: Box[] = [
  // Little
  [0, 0, 73, 108],
  [114, 3, 161, 102],
  [210, 16, 301, 128],
  [327, 36, 401, 138],
  [432, 39, 473, 139],
  [522, 28, 599, 124],
  // sweet
  [80, 188, 144, 287],
  [162, 228, 271, 278],
  [288, 232, 358, 307],
  [381, 205, 452, 280],
  [472, 227, 551, 316],
  // home
  [32, 374, 139, 477],
  [164, 421, 238, 486],
  [261, 390, 401, 458],
  [430, 393, 501, 469],
];

const DOOR: Box = [148, 565, 446, 976];

/** 以背景裁切的方式，把原圖中的單一字形放在相同位置：box 給外層定位，ink 給內層背景 */
function slice([bx0, by0, bx1, by1]: Box): { box: React.CSSProperties; ink: React.CSSProperties } {
  const x0 = Math.max(0, bx0 - PAD);
  const y0 = Math.max(0, by0 - PAD);
  const x1 = Math.min(W - 1, bx1 + PAD);
  const y1 = Math.min(H - 1, by1 + PAD);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  return {
    box: {
      left: `${(x0 / W) * 100}%`,
      top: `${(y0 / H) * 100}%`,
      width: `${(w / W) * 100}%`,
      height: `${(h / H) * 100}%`,
    },
    ink: {
      backgroundImage: `url(${SRC})`,
      backgroundSize: `${(W / w) * 100}% ${(H / h) * 100}%`,
      backgroundPosition: `${(x0 / (W - w)) * 100}% ${(y0 / (H - h)) * 100}%`,
    },
  };
}

export default function LogoLoader({ label = "載入中" }: { label?: string }) {
  return (
    <div className={styles.wrap} role="status" aria-live="polite">
      <div className={styles.logo} aria-hidden="true">
        {LETTERS.map((b, i) => {
          const { box, ink } = slice(b);
          return (
            <span key={i} className={styles.glyph} style={{ ...box, ["--i" as string]: i }}>
              <span className={styles.ink} style={ink} />
            </span>
          );
        })}
        <span className={`${styles.glyph} ${styles.door}`} style={slice(DOOR).box}>
          <span className={styles.ink} style={slice(DOOR).ink} />
        </span>
      </div>
      <p className={styles.label}>
        {label}
        <span className={styles.dots} aria-hidden="true">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </p>
    </div>
  );
}
