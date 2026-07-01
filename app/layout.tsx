import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TimelyRx",
  description: "日历式吃药记录与检查指标趋势追踪",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
