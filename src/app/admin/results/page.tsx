'use client';

import {
  AlertCircle,
  Download,
  Eye,
  Filter,
  Save,
  TrendingDown,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { RichBlocks } from '@/components/RichBlocks';
import type { ChoiceItem, ContentBlock, SubStatementItem } from '@/lib/types';

interface AttemptRow {
  attempt_id: string;
  student_code: string;
  student_name: string;
  class_name: string;
  exam_id: string;
  exam_code: string;
  exam_title: string;
  version_number: number;
  attempt_number: number;
  objective_score: number;
  essay_score: number;
  total_score: number;
  max_score: number;
  grading_status: string;
  completed_seconds: number;
  submitted_at: string;
}

export default function AdminResultsPage() {
  const detailDialogRef = useRef<HTMLDialogElement | null>(null);

  const [items, setItems] = useState<AttemptRow[]>([]);
  const [summary, setSummary] = useState({
    totalAttempts: 0,
    avgScaled10: 0,
    maxScaled10: 0,
    pendingEssayCount: 0,
  });
  const [classBreakdown, setClassBreakdown] = useState<
    Array<{
      className: string;
      attemptCount: number;
      studentCount: number;
      avgScaled10: number;
    }>
  >([]);
  const [mostMissed, setMostMissed] = useState<
    Array<{
      questionId: string;
      partLabel: string;
      questionLabel: string;
      questionType: string;
      examTitle: string;
      versionNumber: number;
      totalAnswered: number;
      wrongCount: number;
      wrongRatePercent: number;
      avgEarnedPoints: number;
      maxPoints: number;
    }>
  >([]);
  const [availableExams, setAvailableExams] = useState<
    Array<{ id: string; exam_code: string; title: string; grade: string }>
  >([]);

  const [examId, setExamId] = useState('');
  const [className, setClassName] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedAttemptDetail, setSelectedAttemptDetail] = useState<{
    attempt: Record<string, unknown>;
    questions: Array<{
      id: string;
      questionLabel: string;
      questionType: string;
      points: number;
      stemBlocks: ContentBlock[];
      choices: ChoiceItem[];
      statements: SubStatementItem[];
      answerKey: {
        correctChoice?: string | null;
        trueFalseKeys?: Record<string, boolean> | null;
        acceptedShortAnswers?: string[] | null;
      } | null;
      studentAnswer: {
        selectedChoice?: string | null;
        trueFalseAnswers?: Record<string, boolean | null> | null;
        shortAnswerRaw?: string;
        essayText?: string;
        earnedPoints: number;
        teacherComment?: string;
      } | null;
    }>;
  } | null>(null);

  const [essayGrades, setEssayGrades] = useState<
    Record<string, { earnedPoints: number; teacherComment: string }>
  >({});
  const [savingGrades, setSavingGrades] = useState(false);

  const loadResults = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (examId) sp.set('examId', examId);
      if (className) sp.set('className', className);
      if (studentQuery) sp.set('studentQuery', studentQuery);
      sp.set('page', String(page));

      const resp = await fetch(`/api/admin/results?${sp.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        setItems(data.items || []);
        setSummary(
          data.summary || {
            totalAttempts: 0,
            avgScaled10: 0,
            maxScaled10: 0,
            pendingEssayCount: 0,
          }
        );
        setClassBreakdown(data.classBreakdown || []);
        setMostMissed(data.mostMissedQuestions || []);
        setAvailableExams(data.availableExams || []);
        setTotalPages(data.totalPages || 1);
      }
    } finally {
      setLoading(false);
    }
  }, [examId, className, studentQuery, page]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const csvExportUrl = () => {
    const sp = new URLSearchParams();
    if (examId) sp.set('examId', examId);
    if (className) sp.set('className', className);
    if (studentQuery) sp.set('studentQuery', studentQuery);
    sp.set('format', 'csv');
    return `/api/admin/results?${sp.toString()}`;
  };

  const openAttemptDetail = async (attemptId: string) => {
    setDetailLoading(true);
    detailDialogRef.current?.showModal();
    try {
      const resp = await fetch(`/api/admin/results/${attemptId}`);
      if (resp.ok) {
        const data = await resp.json();
        setSelectedAttemptDetail(data);
        const initGrades: Record<string, { earnedPoints: number; teacherComment: string }> = {};
        for (const q of data.questions || []) {
          if (q.questionType === 'essay') {
            initGrades[q.id] = {
              earnedPoints: q.studentAnswer?.earnedPoints ?? 0,
              teacherComment: q.studentAnswer?.teacherComment ?? '',
            };
          }
        }
        setEssayGrades(initGrades);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveEssayGrades = async () => {
    if (!selectedAttemptDetail) return;
    const attemptId = String(selectedAttemptDetail.attempt.id);
    setSavingGrades(true);
    try {
      const grades = Object.entries(essayGrades).map(([questionId, g]) => ({
        questionId,
        earnedPoints: g.earnedPoints,
        teacherComment: g.teacherComment,
      }));
      const resp = await fetch(`/api/admin/results/${attemptId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grades }),
      });
      if (resp.ok) {
        detailDialogRef.current?.close();
        await loadResults();
      }
    } finally {
      setSavingGrades(false);
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Quản lý Kết quả Tập trung & Phân tích Câu hay sai
            </h1>
            <p className="text-sm text-slate-500">
              Theo dõi điểm số theo đề, theo lớp, từng học sinh, phiên bản đề đã làm và xuất bảng điểm Excel/CSV.
            </p>
          </div>
          <a
            href={csvExportUrl()}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 shadow-xs"
          >
            <Download className="w-4 h-4" />
            Xuất bảng điểm Excel / CSV
          </a>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Tổng số bài đã nộp</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {summary.totalAttempts}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Điểm TB (Quy đổi thang 10)</div>
            <div className="text-2xl font-extrabold text-teal-700 mt-1">
              {summary.avgScaled10} / 10
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Điểm cao nhất (Thang 10)</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">
              {summary.maxScaled10} / 10
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Bài chờ chấm Tự luận</div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">
              {summary.pendingEssayCount}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              loadResults();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label htmlFor="res-exam" className="block text-xs font-bold text-slate-700 mb-1">
                Lọc theo Đề
              </label>
              <select
                id="res-exam"
                value={examId}
                onChange={(e) => {
                  setExamId(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Tất cả các đề</option>
                {availableExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    [Khối {ex.grade}] {ex.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="res-class" className="block text-xs font-bold text-slate-700 mb-1">
                Lọc theo Lớp
              </label>
              <input
                id="res-class"
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value.toUpperCase())}
                placeholder="VD: 6A1, 9A2..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="res-student" className="block text-xs font-bold text-slate-700 mb-1">
                Tìm Học sinh / Mã HS
              </label>
              <input
                id="res-student"
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Nhập tên hoặc mã học sinh..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Filter className="w-4 h-4" />
              Áp dụng lọc
            </button>
          </form>
        </search>

        {/* Class Breakdown & Most-Missed Questions Analytics */}
        {classBreakdown.length > 0 || mostMissed.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-teal-600" />
                Thống kê theo Lớp
              </h2>
              {classBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có dữ liệu lớp.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {classBreakdown.map((c) => (
                    <div
                      key={c.className}
                      className="py-2 flex items-center justify-between"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setClassName(c.className);
                            setPage(1);
                          }}
                          className="font-bold text-teal-800 hover:underline cursor-pointer"
                        >
                          Lớp {c.className}
                        </button>
                        <span className="text-xs text-slate-500 ml-2">
                          ({c.studentCount} HS • {c.attemptCount} lượt)
                        </span>
                      </div>
                      <span className="font-bold text-slate-900">
                        TB: {c.avgScaled10} / 10
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4 text-rose-600" />
                Các câu nhiều học sinh làm sai hoặc mất điểm nhất
              </h2>
              {mostMissed.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Chưa có câu làm sai nào trong tập kết quả đang chọn.
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {mostMissed.map((m) => (
                    <div
                      key={m.questionId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">
                          {m.partLabel} — {m.questionLabel}
                        </span>
                        <span className="text-slate-500 ml-1.5">
                          ({m.examTitle} • v{m.versionNumber})
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-600">
                          Sai/Thiếu ý: <strong>{m.wrongCount}</strong>/{m.totalAnswered} lượt
                        </span>
                        <span className="rounded-lg bg-rose-100 px-2 py-0.5 font-bold text-rose-900">
                          {m.wrongRatePercent}% làm sai
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}

        {/* Attempts Data Table */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Bảng kết quả làm bài của học sinh"
          className="table-region rounded-2xl border border-slate-200 bg-white shadow-2xs"
        >
          {loading ? (
            <div className="p-10 text-center text-slate-500">Đang tải bảng kết quả...</div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <AlertCircle className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                Chưa có lượt nộp bài nào khớp với bộ lọc hiện tại.
              </p>
            </div>
          ) : (
            <table className="min-w-full border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3.5">Học sinh & Lớp</th>
                  <th className="px-3 py-3.5">Đề & Phiên bản</th>
                  <th className="px-3 py-3.5">Điểm đạt được</th>
                  <th className="px-3 py-3.5">Thời gian làm</th>
                  <th className="px-3 py-3.5">Trạng thái chấm</th>
                  <th className="px-3 py-3.5">Thời điểm nộp</th>
                  <th className="px-4 py-3.5 text-right">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((r) => {
                  const maxPts = Number(r.max_score || 10) || 10;
                  const totalPts = Number(r.total_score || 0);
                  const scaled10 = Number(((totalPts / maxPts) * 10).toFixed(2));
                  const mins = Math.floor(Number(r.completed_seconds || 0) / 60);
                  const secs = Number(r.completed_seconds || 0) % 60;

                  return (
                    <tr key={r.attempt_id} className="hover:bg-slate-50">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <div className="font-bold text-slate-900">{r.student_name}</div>
                        <div className="text-xs text-slate-500">
                          Lớp <strong>{r.class_name}</strong> • Mã: {r.student_code} • Lần{' '}
                          {r.attempt_number}
                        </div>
                      </th>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800 max-w-xs truncate">
                          {r.exam_title}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {r.exam_code} • Phiên bản v{r.version_number}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="font-extrabold text-teal-700 text-base">
                          {totalPts} / {maxPts}
                        </span>
                        {maxPts !== 10 ? (
                          <div className="text-xs text-slate-500">
                            (Thang 10: <strong>{scaled10}</strong>)
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600">
                        {mins} phút {secs} giây
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {r.grading_status === 'pending_essay' ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                            Chờ chấm Tự luận
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                            Đã chấm xong
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-500">
                        {r.submitted_at
                          ? new Date(r.submitted_at).toLocaleString('vi-VN')
                          : ''}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => openAttemptDetail(r.attempt_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-teal-50 hover:border-teal-400 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem từng câu
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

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
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
              >
                Trang trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
              >
                Trang tiếp
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Per-Question Attempt Detail & Manual Essay Grading Modal */}
      <dialog
        ref={detailDialogRef}
        aria-labelledby="attempt-detail-title"
        className="m-auto max-w-4xl w-[94vw] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h1 id="attempt-detail-title" className="text-base font-bold text-slate-900">
            Chi tiết từng câu trả lời của học sinh
          </h1>
          <button
            type="button"
            onClick={() => detailDialogRef.current?.close()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Đóng
          </button>
        </div>

        <div className="p-5 max-h-[80vh] overflow-y-auto space-y-4">
          {detailLoading || !selectedAttemptDetail ? (
            <div className="p-8 text-center text-slate-500">Đang tải bài làm chi tiết...</div>
          ) : (
            <>
              <div className="rounded-xl bg-slate-100 p-3.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  Học sinh:{' '}
                  <strong>{String(selectedAttemptDetail.attempt.student_name)}</strong> (Lớp{' '}
                  {String(selectedAttemptDetail.attempt.class_name)} — Mã:{' '}
                  {String(selectedAttemptDetail.attempt.student_code)})
                </div>
                <div>
                  Đề: <strong>{String(selectedAttemptDetail.attempt.exam_title)}</strong> (v
                  {String(selectedAttemptDetail.attempt.version_number)}) • Tổng điểm:{' '}
                  <strong className="text-teal-700">
                    {String(selectedAttemptDetail.attempt.total_score ?? 0)} /{' '}
                    {String(selectedAttemptDetail.attempt.max_score ?? 10)}
                  </strong>
                </div>
              </div>

              {selectedAttemptDetail.questions.map((q) => {
                const sa = q.studentAnswer;
                const ak = q.answerKey;
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{q.questionLabel}</span>
                      <span className="font-bold text-teal-800">
                        {sa?.earnedPoints ?? 0} / {q.points} điểm
                      </span>
                    </div>

                    <RichBlocks blocks={q.stemBlocks} />

                    {q.questionType === 'multiple_choice' ? (
                      <div className="text-xs bg-slate-50 rounded-lg p-2.5">
                        Học sinh chọn:{' '}
                        <strong>{sa?.selectedChoice || '(Bỏ trống)'}</strong> • Đáp án đúng:{' '}
                        <strong className="text-emerald-700">{ak?.correctChoice}</strong>
                      </div>
                    ) : null}

                    {q.questionType === 'true_false' ? (
                      <div className="text-xs bg-slate-50 rounded-lg p-2.5 space-y-1">
                        {q.statements.map((st) => {
                          const sVal = sa?.trueFalseAnswers?.[st.label];
                          const kVal = ak?.trueFalseKeys?.[st.label];
                          return (
                            <div key={st.label}>
                              Ý <strong>{st.label})</strong> HS chọn:{' '}
                              <strong>
                                {sVal === true ? 'Đúng' : sVal === false ? 'Sai' : '(Trống)'}
                              </strong>{' '}
                              — Đáp án:{' '}
                              <strong className="text-emerald-700">
                                {kVal ? 'Đúng' : 'Sai'}
                              </strong>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}

                    {q.questionType === 'short_answer' ? (
                      <div className="text-xs bg-slate-50 rounded-lg p-2.5">
                        Học sinh điền:{' '}
                        <code className="font-bold">{sa?.shortAnswerRaw || '(Bỏ trống)'}</code> •
                        Đáp số chuẩn:{' '}
                        <strong className="text-emerald-700">
                          {ak?.acceptedShortAnswers?.join(' ; ')}
                        </strong>
                      </div>
                    ) : null}

                    {q.questionType === 'essay' ? (
                      <div className="space-y-2 pt-1">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 whitespace-pre-wrap text-xs">
                          {sa?.essayText || '(Học sinh không nhập nội dung tự luận)'}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Điểm chấm (tối đa {q.points})
                            </label>
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              max={q.points}
                              value={essayGrades[q.id]?.earnedPoints ?? 0}
                              onChange={(e) =>
                                setEssayGrades((prev) => ({
                                  ...prev,
                                  [q.id]: {
                                    earnedPoints: Number(e.target.value || 0),
                                    teacherComment: prev[q.id]?.teacherComment || '',
                                  },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Nhận xét của giáo viên
                            </label>
                            <input
                              type="text"
                              value={essayGrades[q.id]?.teacherComment ?? ''}
                              onChange={(e) =>
                                setEssayGrades((prev) => ({
                                  ...prev,
                                  [q.id]: {
                                    earnedPoints: prev[q.id]?.earnedPoints ?? 0,
                                    teacherComment: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Nhận xét bài làm..."
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {Object.keys(essayGrades).length > 0 ? (
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleSaveEssayGrades}
                    disabled={savingGrades}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {savingGrades ? 'Đang lưu điểm...' : 'Lưu điểm chấm Tự luận'}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </dialog>
    </AdminShell>
  );
}
