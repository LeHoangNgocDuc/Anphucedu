'use client';

import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  FileUp,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import type { ContentCategory, CurriculumChapter, PeriodicTerm } from '@/lib/types';

interface GradeSummaryItem {
  grade: string;
  curriculumId: string;
  title: string;
  bookSeries: string;
  schoolYear: string;
  ppctVerified: boolean;
  ppctStatusLabel: string;
  ppctSource: string;
  warningNote?: string;
  chapterCount: number;
  lessonCount: number;
  examCount: number;
  issueCount: number;
}

interface AuditIssue {
  examId: string;
  examCode: string;
  title: string;
  grade: string;
  contentCategory: ContentCategory;
  periodicTerm: string | null;
  chapterName: string | null;
  lessonName: string | null;
  chapterId: string | null;
  lessonId: string | null;
  issueType: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  suggestedChapterId?: string | null;
  suggestedChapterName?: string | null;
  suggestedLessonId?: string | null;
  suggestedLessonName?: string | null;
  confidence?: 'exact' | 'needs_review';
}

const ISSUE_LABELS: Record<string, string> = {
  unclassified: 'CHƯA XÁC ĐỊNH VỊ TRÍ PPCT',
  missing_lesson_id: 'Thiếu mã chapter_id / lesson_id',
  chapter_not_in_ppct: 'Chương không thuộc PPCT',
  lesson_not_in_ppct: 'Bài không thuộc PPCT',
  misplaced_periodic: 'Lệch phân loại Định kỳ',
  duplicate_metadata: 'Trùng metadata đề',
  unverified_grade_ppct: 'Khối chưa xác nhận PPCT',
};

export default function AdminCurriculumPage() {
  const [gradeSummary, setGradeSummary] = useState<GradeSummaryItem[]>([]);
  const [issues, setIssues] = useState<AuditIssue[]>([]);
  const [catalog, setCatalog] = useState<Record<string, CurriculumChapter[]>>({});
  const [exactBackfillReadyCount, setExactBackfillReadyCount] = useState(0);
  const [totalExamsScanned, setTotalExamsScanned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Upload PPCT Modal/Panel State
  const [uploadGrade, setUploadGrade] = useState('6');
  const [uploadSource, setUploadSource] = useState('');
  const [uploadPreviewChapters, setUploadPreviewChapters] = useState<CurriculumChapter[] | null>(null);
  const [pendingDocxBase64, setPendingDocxBase64] = useState('');

  // Inline Manual Reassignment State
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [editGrade, setEditGrade] = useState('');
  const [editCat, setEditCat] = useState<ContentCategory>('regular');
  const [editTerm, setEditTerm] = useState<PeriodicTerm>('CKI');
  const [editChapterId, setEditChapterId] = useState('');
  const [editLessonId, setEditLessonId] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [auditResp, curResp] = await Promise.all([
        fetch('/api/admin/curriculum/audit'),
        fetch('/api/curriculum'),
      ]);
      if (auditResp.status === 401) {
        return;
      }
      if (!auditResp.ok) {
        const err = await auditResp.json().catch(() => ({}));
        throw new Error(err.error || 'Không tải được dữ liệu kiểm tra PPCT.');
      }
      const auditData = await auditResp.json();
      setGradeSummary(auditData.gradeSummary || []);
      setIssues(auditData.issues || []);
      setExactBackfillReadyCount(auditData.exactBackfillReadyCount || 0);
      setTotalExamsScanned(auditData.totalExamsScanned || 0);

      if (curResp.ok) {
        const curData = await curResp.json();
        setCatalog(curData.catalog || {});
      }
    } catch (e) {
      setErrorMsg((e as Error).message || 'Lỗi tải dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const gParam = sp.get('grade');
    if (gParam) setUploadGrade(gParam);
    loadAll();
    const onAuthed = () => {
      loadAll();
    };
    window.addEventListener('anphuc:teacher-authenticated', onAuthed);
    return () => window.removeEventListener('anphuc:teacher-authenticated', onAuthed);
  }, [loadAll]);

  const handleApplyExactBackfill = async () => {
    setBusyMsg('Đang đồng bộ mã định danh ổn định cho các đề khớp chính xác...');
    setStatusMsg('');
    setErrorMsg('');
    try {
      const resp = await fetch('/api/admin/curriculum/audit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply_exact_backfill' }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Không thể đồng bộ.');
      setStatusMsg(`Đã cập nhật mã PPCT cho ${data.updatedCount || 0} đề khớp chính xác (không thay đổi câu hỏi hay điểm).`);
      await loadAll();
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg('');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    setUploadPreviewChapters(null);
    setPendingDocxBase64('');
    setUploadSource(file.name);

    const buf = await file.arrayBuffer();
    if (file.name.toLowerCase().endsWith('.json')) {
      const text = new TextDecoder('utf-8').decode(buf);
      try {
        const parsed = JSON.parse(text) as CurriculumChapter[];
        setUploadPreviewChapters(parsed);
      } catch {
        setErrorMsg('Tệp JSON PPCT không hợp lệ.');
      }
      return;
    }

    // Encode .docx to base64 and preview parse via API
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const b64 = btoa(binary);
    setPendingDocxBase64(b64);

    setBusyMsg(`Đang phân tích cấu trúc PPCT Toán ${uploadGrade} từ ${file.name}...`);
    try {
      const resp = await fetch('/api/admin/curriculum/audit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload_ppct',
          grade: uploadGrade,
          ppctSource: file.name,
          docxBase64: b64,
          previewOnly: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Không đọc được tệp .docx');
      setUploadPreviewChapters(data.chapters || []);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusyMsg('');
    }
  };

  const handleConfirmUploadPpct = async () => {
    if (!uploadPreviewChapters || uploadPreviewChapters.length === 0) return;
    setBusyMsg(`Đang lưu PPCT chuẩn cho Toán ${uploadGrade}...`);
    setErrorMsg('');
    try {
      const resp = await fetch('/api/admin/curriculum/audit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload_ppct',
          grade: uploadGrade,
          ppctSource: uploadSource || `PPCT Toán ${uploadGrade} xác nhận thủ công`,
          chapters: uploadPreviewChapters,
          previewOnly: false,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Lỗi lưu PPCT.');
      setStatusMsg(`Đã xác nhận PPCT cho Toán ${uploadGrade} (${uploadPreviewChapters.length} chương).`);
      setUploadPreviewChapters(null);
      setPendingDocxBase64('');
      await loadAll();
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg('');
    }
  };

  const startEditingIssue = (issue: AuditIssue) => {
    setEditingIssueId(issue.examId);
    const g = issue.grade || '6';
    setEditGrade(g);
    const cat = issue.contentCategory === 'periodic' ? 'periodic' : 'regular';
    setEditCat(cat);
    setEditTerm((issue.periodicTerm as PeriodicTerm) || 'CKI');
    const chaps = catalog[g] || [];
    const matchedCh =
      chaps.find((c) => c.chapterId === (issue.suggestedChapterId || issue.chapterId)) ||
      chaps[0];
    setEditChapterId(matchedCh?.chapterId || '');
    const matchedLes = matchedCh?.lessons.find(
      (l) => l.lessonId === (issue.suggestedLessonId || issue.lessonId)
    );
    setEditLessonId(matchedLes?.lessonId || matchedCh?.lessons[0]?.lessonId || '');
  };

  const saveManualAssignment = async (examId: string) => {
    setBusyMsg('Đang lưu vị trí PPCT cho đề...');
    setErrorMsg('');
    try {
      const chaps = catalog[editGrade] || [];
      const ch = chaps.find((c) => c.chapterId === editChapterId);
      const les = ch?.lessons.find((l) => l.lessonId === editLessonId);

      const resp = await fetch('/api/admin/curriculum/audit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign_exam',
          examId,
          grade: editGrade,
          contentCategory: editCat,
          periodicTerm: editCat === 'periodic' ? editTerm : null,
          chapterId: editCat === 'regular' ? ch?.chapterId || editChapterId : null,
          chapterName: editCat === 'regular' ? ch?.chapterName || null : null,
          lessonId: editCat === 'regular' ? les?.lessonId || editLessonId : null,
          lessonName: editCat === 'regular' ? les?.lessonName || null : null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Không thể lưu.');
      setEditingIssueId(null);
      setStatusMsg('Đã cập nhật vị trí PPCT cho đề (giữ nguyên toàn bộ câu hỏi và điểm).');
      await loadAll();
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg('');
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-bold text-teal-800 mb-2">
              <BookOpenCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Kiểm toán PPCT & Danh mục dùng chung V5.7
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Chuẩn hóa cây đề theo PPCT
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Đối soát toàn bộ khối lớp và đề thi với PPCT chính thức. Tuyệt đối không xóa câu hỏi, lượt làm hoặc điểm số cũ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {exactBackfillReadyCount > 0 ? (
              <button
                type="button"
                disabled={Boolean(busyMsg)}
                onClick={handleApplyExactBackfill}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2 text-sm font-bold text-white cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                Gắn mã ổn định ({exactBackfillReadyCount} đề khớp 100%)
              </button>
            ) : null}
            <button
              type="button"
              onClick={loadAll}
              disabled={loading || Boolean(busyMsg)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Quét lại ({totalExamsScanned} đề)
            </button>
          </div>
        </header>

        {busyMsg ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-medium text-sky-900">
            {busyMsg}
          </div>
        ) : null}
        {statusMsg ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900">
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-900">
            {errorMsg}
          </div>
        ) : null}

        {/* Per-Grade PPCT Status Matrix */}
        <section aria-label="Tình trạng xác thực PPCT từng khối" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {gradeSummary.map((gs) => (
            <div
              key={gs.grade}
              className={`rounded-2xl border p-4 shadow-sm bg-white ${
                gs.ppctVerified ? 'border-slate-200' : 'border-amber-300 bg-amber-50/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900 text-base">{gs.title}</h2>
                  <div className="text-[11px] font-mono text-slate-500">{gs.curriculumId}</div>
                </div>
                {gs.ppctVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    Đã xác nhận PPCT
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                    {gs.ppctStatusLabel}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600 mt-2 line-clamp-2" title={gs.ppctSource}>
                Nguồn: {gs.ppctSource}
              </p>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-700 tabular-nums">
                <span>
                  <strong>{gs.chapterCount}</strong> chương · <strong>{gs.lessonCount}</strong> bài/mục
                </span>
                <span>
                  <strong>{gs.examCount}</strong> đề
                  {gs.issueCount > 0 ? (
                    <span className="ml-1.5 text-amber-700 font-bold">({gs.issueCount} cần rà)</span>
                  ) : null}
                </span>
              </div>
            </div>
          ))}
        </section>

        {/* Upload PPCT for Unverified Grades (e.g. Grade 6 & Grade 8) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <FileUp className="w-5 h-5 text-teal-700" aria-hidden="true" />
            <h2 className="font-bold text-slate-900">
              Tải lên & Xác nhận PPCT theo khối (hỗ trợ tệp Word .docx hoặc JSON)
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Dành cho các khối đang cảnh báo &quot;Chưa có PPCT được xác nhận&quot; (ví dụ Toán 6, Toán 8). Hệ thống đọc bảng phân phối, cho xem trước toàn bộ Chương → Bài trước khi áp dụng.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="ppct-upload-grade" className="block text-xs font-bold text-slate-700 mb-1">
                Chọn khối cần nạp PPCT
              </label>
              <select
                id="ppct-upload-grade"
                value={uploadGrade}
                onChange={(e) => setUploadGrade(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {gradeSummary.map((gs) => (
                  <option key={gs.grade} value={gs.grade}>
                    {gs.title} ({gs.ppctVerified ? 'Đã xác nhận' : 'Chưa xác nhận PPCT'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ppct-upload-file" className="block text-xs font-bold text-slate-700 mb-1">
                Chọn file PPCT (.docx hoặc .json)
              </label>
              <input
                id="ppct-upload-file"
                type="file"
                accept=".docx,.json"
                onChange={handleFileChange}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>

            {pendingDocxBase64 || uploadPreviewChapters ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleConfirmUploadPpct}
                  disabled={!uploadPreviewChapters?.length || Boolean(busyMsg)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-sm font-bold text-white cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  Xác nhận lưu PPCT ({uploadPreviewChapters?.length || 0} chương)
                </button>
              </div>
            ) : null}
          </div>

          {uploadPreviewChapters && uploadPreviewChapters.length > 0 ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-2 max-h-72 overflow-y-auto">
              <div className="text-xs font-bold text-teal-900">
                Xem trước PPCT Toán {uploadGrade} từ &quot;{uploadSource}&quot;:
              </div>
              {uploadPreviewChapters.map((ch) => (
                <div key={ch.chapterNumber} className="text-xs">
                  <div className="font-bold text-slate-900">{ch.chapterName}</div>
                  <div className="pl-3 text-slate-700">
                    {ch.lessons.map((l) => `${l.lessonCode}: ${l.lessonName}`).join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* Exam Mapping Audit & Unassigned Queue ("CHƯA XÁC ĐỊNH VỊ TRÍ PPCT") */}
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h2 className="font-bold text-slate-900">
                Kiểm tra ánh xạ từng đề thi ({issues.length} lưu ý cần rà)
              </h2>
              <p className="text-xs text-slate-500">
                Các đề chưa khớp bài SGK chuẩn sẽ nằm ở danh sách dưới để giáo viên gán thủ công, không tự động đoán sai bài.
              </p>
            </div>
          </div>

          {issues.length === 0 ? (
            <div className="p-8 text-center text-sm text-emerald-700 font-medium">
              Tất cả {totalExamsScanned} đề hiện có đều khớp với danh mục PPCT và có mã định danh ổn định!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {issues.map((iss, idx) => {
                const isEditing = editingIssueId === iss.examId;
                const editChaps = catalog[editGrade] || [];
                const activeEditChap = editChaps.find((c) => c.chapterId === editChapterId);
                return (
                  <div key={`${iss.examId}-${iss.issueType}-${idx}`} className="p-4 sm:px-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              iss.severity === 'error'
                                ? 'bg-rose-100 text-rose-800'
                                : iss.severity === 'warning'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {ISSUE_LABELS[iss.issueType] || iss.issueType}
                          </span>
                          <span className="font-mono text-xs text-slate-500">{iss.examCode}</span>
                          {iss.grade ? (
                            <span className="text-xs font-bold text-slate-700">Toán {iss.grade}</span>
                          ) : null}
                        </div>
                        <div className="font-bold text-slate-900 text-sm">{iss.title}</div>
                        <div className="text-xs text-slate-600">{iss.message}</div>
                        {iss.chapterName || iss.lessonName ? (
                          <div className="text-xs text-slate-500">
                            Hiện tại: {iss.chapterName || '—'} → {iss.lessonName || '—'}
                          </div>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingIssueId(null) : startEditingIssue(iss)
                        }
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        {isEditing ? 'Hủy sửa' : 'Gán vị trí PPCT'}
                      </button>
                    </div>

                    {isEditing ? (
                      <div className="rounded-xl border border-teal-200 bg-slate-50 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Khối
                          </label>
                          <select
                            value={editGrade}
                            onChange={(e) => {
                              const g = e.target.value;
                              setEditGrade(g);
                              const c0 = (catalog[g] || [])[0];
                              setEditChapterId(c0?.chapterId || '');
                              setEditLessonId(c0?.lessons[0]?.lessonId || '');
                            }}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            {Object.keys(catalog).map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Loại
                          </label>
                          <select
                            value={editCat}
                            onChange={(e) => setEditCat(e.target.value as ContentCategory)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="regular">Thường xuyên</option>
                            <option value="periodic">Định kỳ</option>
                          </select>
                        </div>

                        {editCat === 'periodic' ? (
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Kỳ kiểm tra
                            </label>
                            <select
                              value={editTerm}
                              onChange={(e) => setEditTerm(e.target.value as PeriodicTerm)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="GKI">Giữa kì I (GKI)</option>
                              <option value="CKI">Cuối kì I (CKI)</option>
                              <option value="GKII">Giữa kì II (GKII)</option>
                              <option value="CKII">Cuối kì II (CKII)</option>
                            </select>
                          </div>
                        ) : (
                          <>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Chương PPCT
                              </label>
                              <select
                                value={editChapterId}
                                onChange={(e) => {
                                  const cid = e.target.value;
                                  setEditChapterId(cid);
                                  const found = editChaps.find((c) => c.chapterId === cid);
                                  setEditLessonId(found?.lessons[0]?.lessonId || '');
                                }}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                {editChaps.map((c) => (
                                  <option key={c.chapterId || c.chapterName} value={c.chapterId || ''}>
                                    {c.chapterName}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Bài học PPCT
                              </label>
                              <select
                                value={editLessonId}
                                onChange={(e) => setEditLessonId(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                {(activeEditChap?.lessons || []).map((l) => (
                                  <option key={l.lessonId || l.lessonCode} value={l.lessonId || ''}>
                                    {l.lessonName}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => saveManualAssignment(iss.examId)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" aria-hidden="true" />
                          Xác nhận gán
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
