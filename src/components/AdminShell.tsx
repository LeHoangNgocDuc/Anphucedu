'use client';

import {
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  FolderUp,
  Library,
  Lock,
  LogOut,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { Footer, Navbar } from './Navbar';

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [teacherName, setTeacherName] = useState('');
  const [usingDefaultDevPassword, setUsingDefaultDevPassword] = useState(false);
  const [defaultUsernameHint, setDefaultUsernameHint] = useState<string | null>(null);

  const [username, setUsername] = useState('giaovien');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const checkSession = useCallback(async () => {
    setChecking(true);
    try {
      const resp = await fetch('/api/admin/auth');
      const data = await resp.json();
      const isAuthed = Boolean(data.authenticated);
      setAuthenticated(isAuthed);
      if (isAuthed && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('anphuc:teacher-authenticated'));
      }
      setTeacherName(data.username || '');
      setUsingDefaultDevPassword(Boolean(data.usingDefaultDevPassword));
      setDefaultUsernameHint(data.defaultUsernameHint || null);
      if (data.defaultUsernameHint) {
        setUsername(data.defaultUsernameHint);
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setSubmitting(true);
    try {
      const resp = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setLoginError(data.error || 'Đăng nhập không thành công.');
        setSubmitting(false);
        return;
      }
      setPassword('');
      await checkSession();
    } catch {
      setLoginError('Không kết nối được máy chủ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' });
    setAuthenticated(false);
  };

  const navItems = [
    { href: '/admin', label: 'Danh sách Ngân hàng đề', icon: Library, exact: true },
    { href: '/admin/assignments', label: 'Giao đề cho lớp', icon: ClipboardCheck },
    { href: '/admin/import', label: 'Nạp đề hàng loạt & Thư mục', icon: FolderUp },
    { href: '/admin/curriculum', label: 'Chuẩn hóa PPCT', icon: BookOpenCheck },
    { href: '/admin/results', label: 'Kết quả & Thống kê', icon: BarChart3 },
    { href: '/admin/settings', label: 'Cấu hình & Nhật ký', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {checking ? (
        <main className="flex-1 flex items-center justify-center p-8 text-slate-500">
          Đang kiểm tra quyền giáo viên...
        </main>
      ) : !authenticated ? (
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-teal-600 text-white flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 id="admin-login-heading" className="text-xl font-bold text-slate-900">
                  Đăng nhập Quản trị Giáo viên
                </h1>
                <p className="text-xs text-slate-500">
                  Khu vực quản lý ngân hàng đề, duyệt đáp án và xem bảng điểm
                </p>
              </div>
            </div>

            {usingDefaultDevPassword ? (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Chế độ chạy thử trên máy cá nhân:</strong> Tài khoản mặc định là{' '}
                <code>{defaultUsernameHint || 'giaovien'}</code> / mật khẩu{' '}
                <code>GiaoVien@2026</code>. Khi đưa lên Vercel, hãy đặt biến môi trường{' '}
                <code>ADMIN_PASSWORD</code> và <code>AUTH_SECRET</code> riêng.
              </div>
            ) : null}

            {loginError ? (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 font-medium"
              >
                {loginError}
              </div>
            ) : null}

            <form
              aria-labelledby="admin-login-heading"
              onSubmit={handleLogin}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="admin-user"
                  className="block text-sm font-semibold text-slate-800 mb-1"
                >
                  Tên đăng nhập
                </label>
                <input
                  id="admin-user"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-pass"
                  className="block text-sm font-semibold text-slate-800 mb-1"
                >
                  Mật khẩu giáo viên
                </label>
                <input
                  id="admin-pass"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu quản trị"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                {submitting ? 'Đang xác thực...' : 'Đăng nhập Quản trị'}
              </button>
            </form>
          </div>
        </main>
      ) : (
        <>
          {/* Admin Subbar */}
          <div className="border-b border-slate-200 bg-slate-900 text-white">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <nav aria-label="Menu quản trị Ngân hàng đề" className="flex flex-wrap items-center gap-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = item.exact
                    ? pathname === item.href
                    : pathname?.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-teal-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex items-center gap-3 text-xs">
                {usingDefaultDevPassword ? (
                  <span className="hidden md:inline-flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-amber-200">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Mật khẩu mặc định cục bộ
                  </span>
                ) : null}
                <span className="text-slate-300">
                  Giáo viên: <strong>{teacherName}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Đăng xuất
                </button>
              </div>
            </div>
          </div>

          <main className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 py-7 flex-1">
            {children}
          </main>
        </>
      )}

      <Footer />
    </div>
  );
}
