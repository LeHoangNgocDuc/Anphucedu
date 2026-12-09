'use client';

import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  FolderUp,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import type { ExamStatus, ExamSummary } from '@/lib/types';

const STATUS_META: Record<
  ExamStatus,
  { label: string; badgeCls: string }
> = {
  published: {
    label: 'Đã công khai',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  needs_review: {
    label: 'Cần kiểm tra',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  draft: {
    label: 'Bản nháp',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  archived: {
    label: 'Đã lưu trữ',
    badgeCls: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export default function AdminExamListPage() {
  const [items, setItems] = useState<ExamSummary[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [q, setQ] = useState('');
  const [grade, setGrade] = useState('');
  const [semester, setSemester] = useState('');
  const [topic, setTopic] = useState('');
  const [status, setStatus] = useState('');

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q) sp.set('q', q);
      if (grade) sp.set('grade', grade);
      if (semester) sp.set('semester', semester);
      if (topic) sp.set('topic', topic);
      if (status) sp.set('status', status);
      sp.set('page', String(page));
      sp.set('pageSize', '15');

      const resp = await fetch(`/api/admin/exams?${sp.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        setItems(data.items || []);
        setStats(data.stats || {});
        setTotalPages(data.totalPages || 1);
      }
    } finally {
      setLoading(false);
    }
  }, [q, grade, semester, topic, status, page]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const quickUpdateStatus = async (examId: string, nextStatus: ExamStatus) => {
    const resp = await fetch(`/api/admin/exams/${examId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (resp.ok) {
      fetchList();
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Quản lý Ngân hàng đề Toán</h1>
            <p className="text-sm text-slate-500">
              Xem danh sách đề, trạng thái kiểm tra, phiên bản đề và số lượt học sinh đã làm bài.
            </p>
          </div>
          <Link
            href="/admin/import"
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 shadow-xs"
          >
            <FolderUp className="w-4 h-4" aria-hidden="true" />
            Nạp nhiều đề Word / Chọn thư mục
          </Link>
        </div>

        {/* Status Summary Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { key: '', label: 'Tất cả đề', count: stats.all || 0 },
            { key: 'published', label: 'Đã công khai', count: stats.published || 0 },
            { key: 'needs_review', label: 'Cần kiểm tra', count: stats.needs_review || 0 },
            { key: 'draft', label: 'Bản nháp', count: stats.draft || 0 },
            { key: 'archived', label: 'Đã lưu trữ', count: stats.archived || 0 },
          ].map((tab) => (
            <button
              key={tab.key || 'all'}
              type="button"
              onClick={() => {
                setStatus(tab.key);
                setPage(1);
              }}
              className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                status === tab.key
                  ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-medium text-slate-500">{tab.label}</div>
              <div className="text-xl font-extrabold text-slate-900 mt-0.5">{tab.count}</div>
            </button>
          ))}
        </div>

        {/* Search & Filters */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              fetchList();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label htmlFor="adm-q" className="block text-xs font-semibold text-slate-700 mb-1">
                Tìm kiếm tên đề / mã đề
              </label>
              <div className="relative">
                <input
                  id="adm-q"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Nhập tên đề, mã đề, chủ đề..."
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div>
              <label htmlFor="adm-grade" className="block text-xs font-semibold text-slate-700 mb-1">
                Khối lớp
              </label>
              <select
                id="adm-grade"
                value={grade}
                onChange={(e) => {
                  setGrade(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Tất cả khối</option>
                {['6', '7', '8', '9', '10', '11', '12'].map((g) => (
                  <option key={g} value={g}>
                    Khối {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="adm-sem" className="block text-xs font-semibold text-slate-700 mb-1">
                Học kỳ
              </label>
              <select
                id="adm-sem"
                value={semester}
                onChange={(e) => {
                  setSemester(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Tất cả học kỳ</option>
                <option value="Giữa học kỳ 1">Giữa học kỳ 1</option>
                <option value="Học kỳ 1">Học kỳ 1</option>
                <option value="Giữa học kỳ 2">Giữa học kỳ 2</option>
                <option value="Học kỳ 2">Học kỳ 2</option>
                <option value="Ôn thi vào 10">Ôn thi vào 10</option>
                <option value="Ôn thi THPT">Ôn thi THPT</option>
              </select>
            </div>

            <div>
              <label htmlFor="adm-topic" className="block text-xs font-semibold text-slate-700 mb-1">
                Chủ đề
              </label>
              <input
                id="adm-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Lọc theo chủ đề..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </form>
        </search>

        {/* Semantic Responsive Data Table */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Bảng danh sách đề trong Ngân hàng đề"
          className="table-region rounded-2xl border border-slate-200 bg-white shadow-2xs"
        >
          {loading ? (
            <div className="p-10 text-center text-slate-500">Đang tải danh sách đề...</div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-base font-bold text-slate-800">
                Ngân hàng đề chưa có đề nào khớp bộ lọc
              </p>
              <p className="text-sm text-slate-500">
                Bấm nút <strong>Nạp nhiều đề Word / Chọn thư mục</strong> để đưa các file đề{' '}
                <code>.docx</code> chuẩn hóa vào hệ thống.
              </p>
              <Link
                href="/admin/import"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white"
              >
                <FolderUp className="w-4 h-4" />
                Nạp đề ngay
              </Link>
            </div>
          ) : (
            <table className="min-w-full border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3.5">Tên đề & Mã đề</th>
                  <th className="px-3 py-3.5">Phân loại</th>
                  <th className="px-3 py-3.5">Thời lượng</th>
                  <th className="px-3 py-3.5">Trạng thái</th>
                  <th className="px-3 py-3.5">Phiên bản</th>
                  <th className="px-3 py-3.5">Lượt làm</th>
                  <th className="px-3 py-3.5">Cập nhật</th>
                  <th className="px-4 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((ex) => {
                  const st = STATUS_META[ex.status] || STATUS_META.draft;
                  return (
                    <tr key={ex.id} className="hover:bg-slate-50/80">
                      <th scope="row" className="px-4 py-3.5 text-left font-normal max-w-xs">
                        <Link
                          href={`/admin/exams/${ex.id}`}
                          className="font-bold text-slate-900 hover:text-teal-700 block leading-snug"
                        >
                          {ex.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                            {ex.examCode}
                          </code>
                          <span>• {ex.totalQuestions} câu</span>
                          <span>
                            • {ex.enableEssay ? 'Trắc nghiệm + Tự luận' : '3 phần Trắc nghiệm'}
                          </span>
                        </div>
                      </th>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {ex.subject} • Khối {ex.grade}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ex.semester} • {ex.topic}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap text-slate-700">
                        {ex.durationMinutes} phút
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.badgeCls}`}
                        >
                          {ex.status === 'needs_review' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : ex.status === 'published' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : null}
                          {st.label}
                        </span>
                        {ex.warningCount > 0 ? (
                          <div className="text-[11px] text-amber-700 mt-0.5 font-medium">
                            {ex.warningCount} mục lưu ý
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap font-mono font-bold text-slate-800">
                        v{ex.activeVersionNumber}
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap font-semibold text-slate-800">
                        {ex.attemptCount} lượt
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap text-xs text-slate-500">
                        {new Date(ex.updatedAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/admin/exams/${ex.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-teal-50 hover:border-teal-400"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Xem & Sửa
                          </Link>
                          <Link
                            href={`/admin/exams/${ex.id}#versions`}
                            title="Nạp phiên bản mới cho đề này"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <FilePlus2 className="w-3.5 h-3.5" />
                            v+
                          </Link>
                          {ex.status === 'published' ? (
                            <button
                              type="button"
                              onClick={() => quickUpdateStatus(ex.id, 'draft')}
                              title="Ẩn đề khỏi danh sách học sinh"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              Ẩn
                            </button>
                          ) : ex.status !== 'needs_review' ? (
                            <button
                              type="button"
                              onClick={() => quickUpdateStatus(ex.id, 'published')}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 cursor-pointer"
                            >
                              Công khai
                            </button>
                          ) : null}
                          {ex.status !== 'archived' ? (
                            <button
                              type="button"
                              onClick={() => quickUpdateStatus(ex.id, 'archived')}
                              title="Lưu trữ đề"
                              className="inline-flex items-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 ? (
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">
              Trang {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
              >
                Trang trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
              >
                Trang tiếp
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
