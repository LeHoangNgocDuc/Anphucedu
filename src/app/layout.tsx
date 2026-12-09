import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ngân Hàng Đề Ôn Tập Toán — An Phúc Education',
  description:
    'Hệ thống Ngân hàng đề Toán chuẩn GDPT 2018 — Hỗ trợ đầy đủ Trắc nghiệm ABCD, Đúng/Sai, Trả lời ngắn, giữ nguyên công thức Toán và hình vẽ.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
