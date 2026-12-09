'use client';

import { BookOpen, GraduationCap, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Navbar() {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith('/admin');

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-3 group">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand-logo.png"
            alt="Logo An Phúc Education"
            className="w-10 h-10 rounded-xl object-contain border border-teal-100 bg-teal-50 p-0.5"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-bold tracking-tight text-teal-800 group-hover:text-teal-700">
                AN PHÚC EDUCATION
              </span>
              <span className="hidden sm:inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700 border border-teal-200">
                Ngân Hàng Đề Toán
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Hệ thống Ôn tập & Kiểm tra Trắc nghiệm Toán (3 dạng chuẩn GDPT 2018)
            </p>
          </div>
        </Link>

        <nav aria-label="Điều hướng chính" className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            aria-current={!isAdmin ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
              !isAdmin
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <GraduationCap className="w-4 h-4" aria-hidden="true" />
            Phòng thi Học sinh
          </Link>
          <Link
            href="/admin"
            aria-current={isAdmin ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
              isAdmin
                ? 'bg-slate-900 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            Quản trị Giáo viên
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white py-5">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-teal-600" aria-hidden="true" />
          <span>
            <strong>An Phúc Education</strong> — Hệ thống Ngân hàng đề & Chấm điểm Toán trực tuyến
          </span>
        </div>
        <div>Liên hệ hỗ trợ giáo viên: 097.246.6347</div>
      </div>
    </footer>
  );
}
