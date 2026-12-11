'use client';

import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  BookCheck,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileSpreadsheet,
  History,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Footer, Navbar } from '@/components/Navbar';
import {
  ALL_GRADE_CODES,
  formatGradeLabel,
  type ContentCategory,
  type PeriodicTerm,
} from '@/lib/types';

interface StudentExamItem {
  id: string;
  examCode: string;
  title: string;
  subject: string;
  grade: string;
  contentCategory: ContentCategory;
  periodicTerm: PeriodicTerm | null;
  chapterName: string | null;
  lessonName: string | null;
  semester: string;
  topic: string;
  durationMinutes: number;
  versionNumber: number;
  allowRetake: boolean;
  enableEssay: boolean;
  questionCount: number;
  totalPoints: number;
  schoolHeader: string | null;
  uploadedAt: string;
  batchUploadedAt: string;
  uploadBatchKey: string;
  uploadRound: number;
  attemptStatus: 'done' | 'in_progress' | 'not_started';
}

interface GradeFilterMeta {
  totalCount: number;
}

interface MyAttemptItem {
  id: string;
  examId: string;
  examTitle: string;
  versionNumber: number;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  canSeeScore: boolean;
  totalScore: number | null;
  maxScore: number | null;
}

function formatDateVi(isoStr: string | null | undefined): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

const GRADE_SUBTITLES: Record<string, string> = {
  TS10: 'Tuyển sinh vào 10',
  TNTHPT: 'Tốt nghiệp THPT',
};

export default function StudentHomePage() {
  const [exams, setExams] = useState<StudentExamItem[]>([]);
  const [filterTree, setFilterTree] = useState<Record<string, GradeFilterMeta>>({});
  const [myAttempts, setMyAttempts] = useState<MyAttemptItem[]>([]);
  const [localDoneIds, setLocalDoneIds] = useState<Set<string>>(new Set());
  const [studentSession, setStudentSession] = useState<{
    studentCode: string;
    fullName: string;
    className: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [grade, setGrade] = useState<string>('');
  const [roundSort, setRoundSort] = useState<'newest' | 'oldest'>('newest');
  const [q, setQ] = useState('');

  // Load locally remembered completed exams & last selected grade on device
  useEffect(() => {
    try {
      const savedGrade = localStorage.getItem('nhd_selected_grade_v1');
      if (savedGrade && (ALL_GRADE_CODES as readonly string[]).includes(savedGrade)) {
        setGrade(savedGrade);
      }
      const rawDone = localStorage.getItem('nhd_done_exams_v1');
      if (rawDone) {
        const arr = JSON.parse(rawDone);
        if (Array.isArray(arr)) {
          setLocalDoneIds(new Set(arr.map(String)));
        }
      }
    } catch {
      // ignore localStorage read issues
    }
  }, []);

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (grade) sp.set('grade', grade);
      if (q.trim()) sp.set('q', q.trim());

      const resp = await fetch(`/api/student/exams?${sp.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        const fetchedExams: StudentExamItem[] = data.exams || [];
        const fetchedAttempts: MyAttemptItem[] = data.myAttempts || [];
        setExams(fetchedExams);
        setFilterTree(data.filterTree || {});
        setMyAttempts(fetchedAttempts);
        setStudentSession(data.studentSession || null);

        // Sync server-completed exam IDs into localStorage backup
        const serverDone = fetchedExams
          .filter((e) => e.attemptStatus === 'done')
          .map((e) => e.id);
        for (const att of fetchedAttempts) {
          if (att.status !== 'in_progress') serverDone.push(att.examId);
        }
        if (serverDone.length > 0) {
          setLocalDoneIds((prev) => {
            const merged = new Set(prev);
            let changed = false;
            for (const id of serverDone) {
              if (!merged.has(id)) {
                merged.add(id);
                changed = true;
              }
            }
            if (changed) {
              try {
                localStorage.setItem('nhd_done_exams_v1', JSON.stringify(Array.from(merged)));
              } catch {
                // ignore
              }
            }
            return changed ? merged : prev;
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, [grade, q]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const handleSelectGrade = (nextGrade: string) => {
    setGrade(nextGrade);
    try {
      if (nextGrade) localStorage.setItem('nhd_selected_grade_v1', nextGrade);
      else localStorage.removeItem('nhd_selected_grade_v1');
    } catch {
      // ignore
    }
  };

  const isExamDone = useCallback(
    (ex: StudentExamItem): boolean =>
      ex.attemptStatus === 'done' || localDoneIds.has(ex.id),
    [localDoneIds]
  );

  // Organize exams by Grade -> Upload Rounds ("Lần 1, Lần 2, Lần 3...") sorted newest or oldest
  const groupedByGradeAndRound = useMemo(() => {
    const gradeOrder = [...ALL_GRADE_CODES, ''];
    const gradeBuckets = new Map<string, StudentExamItem[]>();

    for (const ex of exams) {
      const gKey = (ALL_GRADE_CODES as readonly string[]).includes(ex.grade)
        ? ex.grade
        : '';
      const arr = gradeBuckets.get(gKey) || [];
      arr.push(ex);
      gradeBuckets.set(gKey, arr);
    }

    const result: Array<{
      gradeKey: string;
      gradeTitle: string;
      totalExams: number;
      doneExams: number;
      rounds: Array<{
        roundNumber: number;
        uploadedAt: string;
        items: StudentExamItem[];
        doneCount: number;
      }>;
    }> = [];

    for (const gKey of gradeOrder) {
      if (grade && gKey !== grade) continue;
      const gExams = gradeBuckets.get(gKey);
      if (!gExams || gExams.length === 0) continue;

      const roundMap = new Map<
        number,
        { uploadedAt: string; items: StudentExamItem[] }
      >();

      for (const ex of gExams) {
        const rNum = ex.uploadRound || 1;
        const cur = roundMap.get(rNum);
        if (!cur) {
          roundMap.set(rNum, {
            uploadedAt: ex.batchUploadedAt || ex.uploadedAt,
            items: [ex],
          });
        } else {
          cur.items.push(ex);
          if ((ex.batchUploadedAt || ex.uploadedAt) > cur.uploadedAt) {
            cur.uploadedAt = ex.batchUploadedAt || ex.uploadedAt;
          }
        }
      }

      const sortedRounds = Array.from(roundMap.entries())
        .sort((a, b) => (roundSort === 'newest' ? b[0] - a[0] : a[0] - b[0]))
        .map(([roundNumber, meta]) => {
          const sortedItems = [...meta.items].sort((a, b) =>
            a.title.localeCompare(b.title, 'vi', { numeric: true })
          );
          const doneCount = sortedItems.filter((it) => isExamDone(it)).length;
          return {
            roundNumber,
            uploadedAt: meta.uploadedAt,
            items: sortedItems,
            doneCount,
          };
        });

      const doneExams = gExams.filter((it) => isExamDone(it)).length;

      result.push({
        gradeKey: gKey,
        gradeTitle: gKey
          ? GRADE_SUBTITLES[gKey]
            ? `${formatGradeLabel(gKey)} — ${GRADE_SUBTITLES[gKey]}`
            : `Khối ${gKey} (${formatGradeLabel(gKey)})`
          : 'Đề chung',
        totalExams: gExams.length,
        doneExams,
        rounds: sortedRounds,
      });
    }

    return result;
  }, [exams, grade, isExamDone, roundSort]);

  const totalOpenAllGrades = useMemo(
    () =>
      Object.values(filterTree).reduce(
        (sum, meta) => sum + (meta?.totalCount || 0),
        0
      ),
    [filterTree]
  );

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero banner */}
      <section className="bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 text-white py-7 sm:py-9 px-4">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-teal-100 mb-2">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Đề kiểm tra &amp; ôn tập Toán trực tuyến</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight">
              Đề Kiểm Tra &amp; Ôn Tập Theo Khối Lớp
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-teal-100">
              Chọn khối lớp của em để xem các đề theo từng lần giáo viên tải lên (Lần 1, Lần 2, Lần 3…) và nhận biết ngay đề chưa làm.
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl w-full px-3.5 sm:px-6 lg:px-8 py-5 sm:py-8 flex-1 space-y-6">
        {/* Student's active session & recent attempts */}
        {studentSession && myAttempts.length > 0 ? (
          <section
            aria-labelledby="my-attempts-heading"
            className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 sm:p-5"
          >
            <h2
              id="my-attempts-heading"
              className="text-sm sm:text-base font-bold text-teal-950 flex items-center gap-2 mb-3"
            >
              <History className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>
                Bài làm gần đây của {studentSession.fullName} ({studentSession.className} — Mã:{' '}
                {studentSession.studentCode})
              </span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {myAttempts.slice(0, 6).map((att) => (
                <Link
                  key={att.id}
                  href={`/lam-bai/${att.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-white px-4 py-3 hover:border-teal-500 transition-colors shadow-2xs"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {att.examTitle}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      v{att.versionNumber} • Lần làm {att.attemptNumber} •{' '}
                      {att.status === 'in_progress' ? (
                        <span className="text-amber-700 font-semibold">Đang làm dở</span>
                      ) : (
                        <span className="text-teal-700 font-semibold">Đã làm</span>
                      )}
                    </p>
                  </div>
                  {att.canSeeScore && att.totalScore !== null ? (
                    <span className="shrink-0 rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white">
                      {att.totalScore}/{att.maxScore} đ
                    </span>
                  ) : (
                    <ArrowRight className="w-4 h-4 text-teal-700 shrink-0" />
                  )}
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* CHỌN KHỐI LỚP & SẮP XẾP LẦN TẢI ĐỀ */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                1. Chọn khối / lớp của em
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Bấm chọn khối lớp để xem các lần tải đề dành riêng cho lớp mình.
              </p>
            </div>

            {grade || q.trim() ? (
              <button
                type="button"
                onClick={() => {
                  handleSelectGrade('');
                  setQ('');
                }}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Xem tất cả khối ({totalOpenAllGrades})
              </button>
            ) : null}
          </div>

          {/* Lưới chọn khối: vừa vặn điện thoại (2-3 cột không tràn ngang) & máy tính (5-9 cột) */}
          <div className="grid grid-cols-2 min-[460px]:grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2.5">
            {ALL_GRADE_CODES.map((g) => {
              const count = filterTree[g]?.totalCount || 0;
              const isSelected = grade === g;
              const subtitle = GRADE_SUBTITLES[g];
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => handleSelectGrade(isSelected ? '' : g)}
                  className={`min-h-[58px] flex flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-center transition-all cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-600 text-white shadow-xs ring-2 ring-teal-600/30'
                      : count > 0
                      ? 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 hover:bg-teal-50/40'
                      : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300'
                  }`}
                >
                  <span className="text-sm sm:text-base font-extrabold leading-tight">
                    {formatGradeLabel(g)}
                  </span>
                  {subtitle ? (
                    <span
                      className={`text-[11px] font-medium leading-tight mt-0.5 ${
                        isSelected ? 'text-teal-100' : 'text-slate-500'
                      }`}
                    >
                      {subtitle}
                    </span>
                  ) : null}
                  <span
                    className={`text-xs font-semibold mt-0.5 ${
                      isSelected
                        ? 'text-teal-100'
                        : count > 0
                        ? 'text-teal-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {count} đề
                  </span>
                </button>
              );
            })}
          </div>

          {/* Thanh sắp xếp Lần tải lên (Mới nhất / Cũ nhất) & Tìm nhanh tên đề */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-700">
                2. Thứ tự lần tải lên:
              </span>
              <div className="inline-flex rounded-xl border border-slate-300 bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setRoundSort('newest')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    roundSort === 'newest'
                      ? 'bg-white text-teal-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowDownWideNarrow className="w-4 h-4" />
                  Mới nhất trước
                </button>
                <button
                  type="button"
                  onClick={() => setRoundSort('oldest')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    roundSort === 'oldest'
                      ? 'bg-white text-teal-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowUpNarrowWide className="w-4 h-4" />
                  Cũ nhất trước
                </button>
              </div>
            </div>

            <div className="relative w-full md:w-72">
              <input
                id="quick-exam-search"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                autoCorrect="off"
                spellCheck={false}
                placeholder="Tìm nhanh tên đề..."
                aria-label="Tìm nhanh tên đề"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>
        </search>

        {/* DANH SÁCH ĐỀ KIỂM TRA THEO KHỐI & LẦN TẢI LÊN (LẦN 1, LẦN 2, LẦN 3...) */}
        <section aria-labelledby="exam-list-heading" className="space-y-6">
          <h2 id="exam-list-heading" className="sr-only">
            Danh sách đề kiểm tra theo khối và lần tải lên
          </h2>

          {loading ? (
            <div
              role="status"
              className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500"
            >
              Đang tải danh sách đề kiểm tra...
            </div>
          ) : groupedByGradeAndRound.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 sm:p-12 text-center space-y-3">
              <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-base font-bold text-slate-800">
                {grade
                  ? `Hiện chưa có đề nào được mở cho ${formatGradeLabel(grade)}`
                  : 'Hiện chưa có đề kiểm tra nào được mở'}
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Em vui lòng chọn khối lớp khác hoặc quay lại sau khi giáo viên tải đề mới lên.
              </p>
              {grade || q.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    handleSelectGrade('');
                    setQ('');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Xem tất cả các khối
                </button>
              ) : null}
            </div>
          ) : (
            groupedByGradeAndRound.map((gradeGroup) => (
              <div
                key={gradeGroup.gradeKey || 'other'}
                className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
              >
                {/* Tiêu đề Khối lớp */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white px-4 sm:px-6 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg bg-teal-500 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide text-slate-950">
                      {formatGradeLabel(gradeGroup.gradeKey)}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold">
                      {gradeGroup.gradeTitle}
                    </h3>
                  </div>
                  <div className="text-xs sm:text-sm text-slate-300 font-medium">
                    Đã làm:{' '}
                    <strong className="text-teal-300">{gradeGroup.doneExams}</strong> /{' '}
                    {gradeGroup.totalExams} đề
                  </div>
                </div>

                {/* Các lần tải đề lên trong khối: Lần 1, Lần 2, Lần 3... */}
                <div className="divide-y divide-slate-200">
                  {gradeGroup.rounds.map((round) => (
                    <div key={round.roundNumber} className="p-4 sm:p-6 space-y-3.5">
                      {/* Thanh tiêu đề Lần tải lên */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1 text-xs sm:text-sm font-extrabold text-white shadow-2xs">
                            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                            Lần {round.roundNumber}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-slate-600">
                            <CalendarDays className="w-4 h-4 text-teal-700" aria-hidden="true" />
                            Ngày tải lên: {formatDateVi(round.uploadedAt)}
                          </span>
                        </div>

                        <span className="text-xs font-bold text-slate-500">
                          {round.doneCount}/{round.items.length} đề đã làm
                        </span>
                      </div>

                      {/* Danh sách đề trong Lần tải này */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {round.items.map((exam) => {
                          const done = isExamDone(exam);
                          const inProg = !done && exam.attemptStatus === 'in_progress';

                          return (
                            <article
                              key={exam.id}
                              className={`flex flex-col justify-between gap-3.5 rounded-2xl border p-4 transition-all ${
                                done
                                  ? 'border-emerald-200 bg-emerald-50/35 hover:border-emerald-400'
                                  : 'border-slate-200 bg-slate-50/40 hover:bg-white hover:border-teal-500 hover:shadow-xs'
                              }`}
                            >
                              <div className="space-y-2">
                                {/* Hàng nhãn Trạng thái Chưa làm / Đã làm & Ngày tải lên */}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {done ? (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-3 py-1 text-xs font-extrabold text-emerald-900">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                      Đã làm
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-xs font-extrabold text-amber-950">
                                      <CircleDashed className="w-3.5 h-3.5 text-amber-700" />
                                      {inProg ? 'Chưa làm xong' : 'Chưa làm'}
                                    </span>
                                  )}

                                  <span className="text-xs font-medium text-slate-500">
                                    Tải lên: {formatDateVi(exam.uploadedAt)}
                                  </span>
                                </div>

                                {/* Tên đề */}
                                <h4 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                                  {exam.title}
                                </h4>

                                {/* Thông tin ngắn gọn: thời gian & số câu */}
                                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-600 pt-0.5">
                                  <span className="inline-flex items-center gap-1 font-semibold">
                                    <Clock className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                                    {exam.durationMinutes} phút
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-semibold">
                                    <BookCheck className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                                    {exam.questionCount} câu ({exam.totalPoints} đ)
                                  </span>
                                </div>
                              </div>

                              <Link
                                href={`/de/${exam.id}`}
                                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                                  done
                                    ? 'border border-emerald-600 bg-white text-emerald-800 hover:bg-emerald-50'
                                    : 'bg-teal-600 text-white hover:bg-teal-700'
                                }`}
                              >
                                {done ? 'Xem lại / Làm lại đề này' : 'Vào làm bài'}
                                <ArrowRight className="w-4 h-4" aria-hidden="true" />
                              </Link>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
