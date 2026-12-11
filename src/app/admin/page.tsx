'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  FolderUp,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import {
  PERIODIC_TERM_LABELS,
  type ExamStatus,
  type ExamSummary,
} from '@/lib/types';

const STATUS_META: Record<
  ExamStatus,
  { label: string; badgeCls: string }
> = {
  uploading: {
    label: 'Đang tải lên',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  processing: {
    label: 'Đang xử lý',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  published: {
    label: 'Đã công khai',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  needs_review: {
    label: 'Chờ giáo viên kiểm tra',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  draft: {
    label: 'Bản nháp',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  archived: {
    label: 'Đã lưu trữ',
    badgeCls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  trashed: {
    label: 'Thùng rác',
    badgeCls: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  failed: {
    label: 'Lỗi xử lý',
    badgeCls: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export default function AdminExamListPage() {
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);

  const [items, setItems] = useState<ExamSummary[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [q, setQ] = useState('');
  const [grade, setGrade] = useState('');
  const [contentCategory, setContentCategory] = useState('');
  const [topic, setTopic] = useState('');
  const [status, setStatus] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmState, setConfirmState] = useState<{
    mode: 'trash' | 'permanent_delete';
    targets: ExamSummary[];
  } | null>(null);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q) sp.set('q', q);
      if (grade) sp.set('grade', grade);
      if (contentCategory) sp.set('contentCategory', contentCategory);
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
        setSelectedIds([]);
      }
    } finally {
      setLoading(false);
    }
  }, [q, grade, contentCategory, topic, status, page]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const openConfirmModal = (mode: 'trash' | 'permanent_delete', targets: ExamSummary[]) => {
    if (targets.length === 0) return;
    setConfirmState({ mode, targets });
    requestAnimationFrame(() => {
      if (confirmDialogRef.current && !confirmDialogRef.current.open) {
        confirmDialogRef.current.showModal();
      }
    });
  };

  const closeConfirmModal = () => {
    if (confirmDialogRef.current?.open) {
      confirmDialogRef.current.close();
    }
    setConfirmState(null);
  };

  const quickUpdateStatus = async (examId: string, nextStatus: ExamStatus) => {
    setFeedbackMsg('');
    const resp = await fetch(`/api/admin/exams/${examId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setFeedbackMsg(data.error || 'Không thể cập nhật trạng thái đề.');
      return;
    }
    fetchList();
  };

  const executeLifecycleAction = async (
    action: 'trash' | 'restore' | 'permanent_delete',
    examIds: string[]
  ) => {
    if (examIds.length === 0) return;
    setActionBusy(true);
    setFeedbackMsg('');
    try {
      const resp = await fetch('/api/admin/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          examIds,
          confirmedPermanent: action === 'permanent_delete',
        }),
      });
      const data = await resp.json();
      if (resp.ok) {
        setFeedbackMsg(data.message || 'Thao tác hoàn tất.');
        closeConfirmModal();
        await fetchList();
      } else {
        setFeedbackMsg(data.error || 'Không thể thực hiện thao tác.');
      }
    } finally {
      setActionBusy(false);
    }
  };

  const allOnPageSelected =
    items.length > 0 && items.every((it) => selectedIds.includes(it.id));

  const toggleSelectAllOnPage = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((it) => it.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedExams = items.filter((it) => selectedIds.includes(it.id));
  const isTrashView = status === 'trashed';

  return (
    <AdminShell>
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Quản lý Ngân hàng đề Toán
            </h1>
            <p className="text-sm text-slate-500">
              Quản lý phân loại, sửa câu hỏi & công thức, công khai, xóa đề vào thùng rác hoặc khôi phục an toàn.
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

        {feedbackMsg ? (
          <div
            role="status"
            className="rounded-xl border border-teal-300 bg-teal-50 p-3.5 text-sm font-semibold text-teal-950 flex items-center justify-between gap-3"
          >
            <span>{feedbackMsg}</span>
            <button
              type="button"
              onClick={() => setFeedbackMsg('')}
              className="text-teal-700 hover:text-teal-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : null}

        {/* Status Summary Tabs (including Trash) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { key: '', label: 'Tất cả đề', count: stats.all || 0 },
            { key: 'published', label: 'Đã công khai', count: stats.published || 0 },
            { key: 'needs_review', label: 'Chờ kiểm tra', count: stats.needs_review || 0 },
            { key: 'draft', label: 'Bản nháp', count: stats.draft || 0 },
            { key: 'archived', label: 'Đã lưu trữ', count: stats.archived || 0 },
            { key: 'trashed', label: 'Thùng rác', count: stats.trashed || 0 },
          ].map((tab) => (
            <button
              key={tab.key || 'all'}
              type="button"
              onClick={() => {
                setStatus(tab.key);
                setPage(1);
              }}
              className={`rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                status === tab.key
                  ? tab.key === 'trashed'
                    ? 'border-rose-600 bg-rose-50/70 ring-1 ring-rose-600'
                    : 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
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
                  placeholder="Nhập tên đề, mã đề, chương, bài..."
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
                {['6', '7', '8', '9', '10', '11', '12', 'TS10', 'TNTHPT'].map((g) => (
                  <option key={g} value={g}>
                    {g === 'TS10'
                      ? 'TS10 (Tuyển sinh vào 10)'
                      : g === 'TNTHPT'
                      ? 'TNTHPT (Tốt nghiệp THPT)'
                      : `Toán ${g} (Khối ${g})`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="adm-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                Loại nội dung
              </label>
              <select
                id="adm-cat"
                value={contentCategory}
                onChange={(e) => {
                  setContentCategory(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Tất cả loại đề</option>
                <option value="regular">Ôn tập thường xuyên</option>
                <option value="periodic">Kiểm tra định kỳ</option>
                <option value="unclassified">Chưa phân loại</option>
              </select>
            </div>

            <div>
              <label htmlFor="adm-topic" className="block text-xs font-semibold text-slate-700 mb-1">
                Chương / Bài / Kỳ
              </label>
              <input
                id="adm-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Lọc chương, bài..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </form>
        </search>

        {/* Bulk Action Bar when 1+ exams selected */}
        {selectedExams.length > 0 ? (
          <div className="rounded-2xl border-2 border-slate-800 bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
            <div className="text-xs sm:text-sm font-bold">
              Đã chọn {selectedExams.length} đề trên trang này
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isTrashView ? (
                <>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => executeLifecycleAction('restore', selectedIds)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Khôi phục {selectedExams.length} đề đã chọn
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => openConfirmModal('permanent_delete', selectedExams)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa vĩnh viễn ({selectedExams.length})
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => openConfirmModal('trash', selectedExams)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa {selectedExams.length} đề đã chọn (Chuyển vào Thùng rác)
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-xl border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                Bỏ chọn
              </button>
            </div>
          </div>
        ) : null}

        {/* Semantic Responsive Data Table inside isolated scroll container */}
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
                {isTrashView
                  ? 'Thùng rác đang trống'
                  : 'Ngân hàng đề chưa có đề nào khớp bộ lọc'}
              </p>
              {!isTrashView ? (
                <>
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
                </>
              ) : null}
            </div>
          ) : (
            <table className="min-w-full border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-bold uppercase text-slate-600">
                <tr>
                  <th className="w-10 px-3 py-3.5">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả đề trên trang này"
                      checked={allOnPageSelected}
                      onChange={toggleSelectAllOnPage}
                      className="w-4 h-4 accent-teal-600 cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-3.5">Tên đề & Mã đề</th>
                  <th className="px-3 py-3.5">Phân loại</th>
                  <th className="px-3 py-3.5">Thời lượng</th>
                  <th className="px-3 py-3.5">Trạng thái</th>
                  <th className="px-3 py-3.5">Phiên bản</th>
                  <th className="px-3 py-3.5">Lượt làm</th>
                  <th className="px-4 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((ex) => {
                  const st = STATUS_META[ex.status] || STATUS_META.draft;
                  const checked = selectedIds.includes(ex.id);
                  const categoryBadge =
                    ex.contentCategory === 'periodic' && ex.periodicTerm
                      ? PERIODIC_TERM_LABELS[ex.periodicTerm]
                      : ex.contentCategory === 'regular'
                      ? [ex.chapterName, ex.lessonName].filter(Boolean).join(' → ') ||
                        'Ôn tập thường xuyên'
                      : 'Chưa phân loại';

                  return (
                    <tr
                      key={ex.id}
                      className={`hover:bg-slate-50/80 ${checked ? 'bg-teal-50/30' : ''}`}
                    >
                      <td className="px-3 py-3.5 align-top">
                        <input
                          type="checkbox"
                          aria-label={`Chọn đề ${ex.title}`}
                          checked={checked}
                          onChange={() => toggleSelectOne(ex.id)}
                          className="mt-1 w-4 h-4 accent-teal-600 cursor-pointer"
                        />
                      </td>
                      <th scope="row" className="px-3 py-3.5 text-left font-normal max-w-xs">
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
                          <span>• {new Date(ex.updatedAt).toLocaleDateString('vi-VN')}</span>
                        </div>
                      </th>
                      <td className="px-3 py-3.5 max-w-[240px]">
                        <div className="font-semibold text-slate-800">
                          {ex.subject} • {ex.grade ? `Toán ${ex.grade}` : 'Chưa chọn khối'}
                        </div>
                        <div
                          className={`text-xs mt-0.5 line-clamp-2 ${
                            ex.contentCategory === 'unclassified'
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-500'
                          }`}
                        >
                          {categoryBadge}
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
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {ex.status === 'trashed' ? (
                            <>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => executeLifecycleAction('restore', [ex.id])}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Khôi phục
                              </button>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => openConfirmModal('permanent_delete', [ex])}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa vĩnh viễn
                              </button>
                            </>
                          ) : (
                            <>
                              <Link
                                href={`/admin/exams/${ex.id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-teal-50 hover:border-teal-400"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Sửa đề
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
                              <button
                                type="button"
                                onClick={() => openConfirmModal('trash', [ex])}
                                title="Xóa đề (chuyển vào Thùng rác)"
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa đề
                              </button>
                            </>
                          )}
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

      {/* Confirmation Modal for Trash vs Permanent Delete */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby="delete-confirm-title"
        onCancel={(e) => {
          e.preventDefault();
          closeConfirmModal();
        }}
        className="m-auto w-[94vw] max-w-lg rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        {confirmState ? (
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`rounded-full p-2.5 shrink-0 ${
                  confirmState.mode === 'permanent_delete'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 id="delete-confirm-title" className="text-base sm:text-lg font-bold text-slate-900">
                  {confirmState.mode === 'permanent_delete'
                    ? `Cảnh báo: Xóa vĩnh viễn ${confirmState.targets.length} đề?`
                    : `Xác nhận xóa ${confirmState.targets.length} đề khỏi danh sách học sinh?`}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {confirmState.mode === 'permanent_delete' ? (
                    <span>
                      Thao tác này sẽ <strong>xóa vĩnh viễn dữ liệu đề</strong> và không thể khôi phục lại.{' '}
                      <em>
                        (Lưu ý bảo vệ dữ liệu: Đề nào đã có học sinh làm bài sẽ tự động được giữ lại trong Thùng rác để không làm mất lịch sử kết quả của học sinh).
                      </em>
                    </span>
                  ) : (
                    <span>
                      Sau khi xác nhận, đề sẽ <strong>biến mất ngay khỏi danh sách học sinh chọn làm</strong> và chuyển vào <strong>Thùng rác</strong>. Mọi bài làm, điểm số liên quan được giữ nguyên và thầy có thể khôi phục bất cứ lúc nào.
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 max-h-48 overflow-y-auto space-y-1.5">
              <div className="text-xs font-bold text-slate-700">
                Danh sách đề sắp xóa ({confirmState.targets.length}):
              </div>
              <ul className="list-disc pl-5 text-xs sm:text-sm text-slate-900 space-y-1">
                {confirmState.targets.map((t) => (
                  <li key={t.id}>
                    <strong>{t.title}</strong>{' '}
                    <span className="text-xs text-slate-500">
                      (Mã: {t.examCode}
                      {t.attemptCount > 0 ? ` • Đã có ${t.attemptCount} lượt làm` : ''})
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={closeConfirmModal}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() =>
                  executeLifecycleAction(
                    confirmState.mode,
                    confirmState.targets.map((t) => t.id)
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {actionBusy
                  ? 'Đang xử lý...'
                  : confirmState.mode === 'permanent_delete'
                  ? 'Tôi hiểu — Xóa vĩnh viễn'
                  : 'Xác nhận Xóa đề'}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </AdminShell>
  );
}
