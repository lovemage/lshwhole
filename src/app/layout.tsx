import type { Metadata } from "next";
import { Chiron_GoRound_TC } from "next/font/google";
import "./globals.css";

// 可變字重字型；中文字會依 unicode-range 分段，只下載頁面用到的部分，因此不預先載入
const chironGoRoundTC = Chiron_GoRound_TC({
  subsets: ["latin"],
  variable: "--font-chiron-goround-tc",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "LshWholesale",
  description: "Wholesale e-commerce platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant" className={`light ${chironGoRoundTC.variable}`}>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
