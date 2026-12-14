import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ngân Hàng Đề Ôn Tập Toán — An Phúc Education',
  description:
    'Hệ thống Ngân hàng đề Toán chuẩn GDPT 2018 — Vững kiến thức. Chắc tương lai. Hỗ trợ đầy đủ Trắc nghiệm ABCD, Đúng/Sai, Trả lời ngắn.',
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        className="min-h-screen flex flex-col bg-slate-50 text-slate-900 antialiased"
        style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
      >
        {children}
      </body>
    </html>
  );
}
