import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ZERO AFFILIATE", template: "%s | ZERO AFFILIATE" },
  description: "비공개 레퍼럴 관리 대시보드",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "ZERO AFF", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
