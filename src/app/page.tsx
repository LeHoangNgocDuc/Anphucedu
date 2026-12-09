'use client';

import {
  ArrowRight,
  BookCheck,
  BookOpen,
  CalendarCheck2,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  History,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Footer, Navbar } from '@/components/Navbar';
import {
  PERIODIC_TERM_LABELS,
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
}

interface GradeFilterMeta {
  totalCount: number;
  regularCount: number;
  periodicCount: number;
  periodicCounts: Record<PeriodicTerm, number>;
  chapters: Array<{
    chapterName: string;
    examCount: number;
    lessons: Array<{ lessonName: string; examCount: number }>;
  }>;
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

const GRADES = ['6', '7', '8', '9', '10', '11', '12'];
const PERIODIC_TERMS: PeriodicTerm[] = ['GKI', 'CKI', 'GKII', 'CKII'];

export default function StudentHomePage() {
  const [exams, setExams] = useState<StudentExamItem[]>([]);
  const [filterTree, setFilterTree] = useState<Record<string, GradeFilterMeta>>({});
  const [myAttempts, setMyAttempts] = useState<MyAttemptItem[]>([]);
  const [studentSession, setStudentSession] = useState<{
    studentCode: string;
    fullName: string;
    className: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Guided step-by-step selection state (Section 2)
  const [grade, setGrade] = useState('');
  const [contentCategory, setContentCategory] = useState<'' | 'regular' | 'periodic'>('');
  const [chapterName, setChapterName] = useState('');
  const [lessonName, setLessonName] = useState(''); // '__ALL__' = Tất cả bài trong chương
  const [periodicTerm, setPeriodicTerm] = useState<'' | PeriodicTerm>('');
  const [q, setQ] = useState('');

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (grade) sp.set('grade', grade);
      if (contentCategory) sp.set('contentCategory', contentCategory);
      if (contentCategory === 'regular') {
        if (chapterName) sp.set('chapterName', chapterName);
        if (lessonName) sp.set('lessonName', lessonName);
      } else if (contentCategory === 'periodic') {
        if (periodicTerm) sp.set('periodicTerm', periodicTerm);
      }
      if (q.trim()) sp.set('q', q.trim());

      const resp = await fetch(`/api/student/exams?${sp.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        setExams(data.exams || []);
        setFilterTree(data.filterTree || {});
        setMyAttempts(data.myAttempts || []);
        setStudentSession(data.studentSession || null);
      }
    } finally {
      setLoading(false);
    }
  }, [grade, contentCategory, chapterName, lessonName, periodicTerm, q]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const handleSelectGrade = (g: string) => {
    setGrade(g);
    setContentCategory('');
    setChapterName('');
    setLessonName('');
    setPeriodicTerm('');
  };

  const handleSelectCategory = (cat: 'regular' | 'periodic') => {
    setContentCategory(cat);
    setChapterName('');
    setLessonName('');
    setPeriodicTerm('');
  };

  const handleSelectChapter = (chap: string) => {
    setChapterName(chap);
    setLessonName('__ALL__');
  };

  const resetAllSelections = () => {
    setGrade('');
    setContentCategory('');
    setChapterName('');
    setLessonName('');
    setPeriodicTerm('');
    setQ('');
  };

  const currentGradeMeta = grade ? filterTree[grade] : undefined;
  const nonEmptyChapters = currentGradeMeta?.chapters || [];
  const selectedChapterMeta = nonEmptyChapters.find((c) => c.chapterName === chapterName);
  const nonEmptyLessons = selectedChapterMeta?.lessons || [];

  // Build clear active path breadcrumb (e.g. "Toán 7 → Ôn tập thường xuyên → Chương 2 → Bài 3")
  const breadcrumbSegments = useMemo(() => {
    const parts: string[] = [];
    if (grade) parts.push(`Toán ${grade}`);
    if (contentCategory === 'regular') {
      parts.push('Ôn tập thường xuyên');
      if (chapterName) parts.push(chapterName);
      if (lessonName) {
        parts.push(
          lessonName === '__ALL__' ? 'Tất cả bài trong chương' : lessonName
        );
      }
    } else if (contentCategory === 'periodic') {
      parts.push('Kiểm tra định kỳ');
      if (periodicTerm) parts.push(PERIODIC_TERM_LABELS[periodicTerm]);
    }
    return parts;
  }, [grade, contentCategory, chapterName, lessonName, periodicTerm]);

  const hasAnySelection = Boolean(
    grade || contentCategory || chapterName || lessonName || periodicTerm || q.trim()
  );

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero banner */}
      <section className="bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 text-white py-8 sm:py-10 px-4">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-teal-100 mb-2.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Chuẩn đề Toán mới: Trắc nghiệm ABCD • Đúng/Sai • Trả lời ngắn</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight">
              Ngân Hàng Đề Ôn Tập & Kiểm Tra Toán Trực Tuyến
            </h1>
            <p className="mt-2 text-sm sm:text-base text-teal-100">
              Chọn khối lớp và nội dung ôn tập theo từng bước bên dưới để vào làm bài ngay trên điện thoại hoặc máy tính.
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex-1 space-y-6 sm:space-y-8">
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
                      v{att.versionNumber} • Lần {att.attemptNumber} •{' '}
                      {att.status === 'in_progress' ? (
                        <span className="text-amber-700 font-semibold">Đang làm dở</span>
                      ) : (
                        <span className="text-teal-700 font-semibold">Đã nộp</span>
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

        {/* STEP-BY-STEP STUDENT EXAM PICKER (Section 1 & Section 2) */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-5">
          {/* Top Bar: Active Breadcrumb + Reset + Quick Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Chọn đề theo từng bước
              </div>
              {breadcrumbSegments.length > 0 ? (
                <div
                  aria-live="polite"
                  className="flex flex-wrap items-center gap-1.5 text-sm sm:text-base font-bold text-slate-900"
                >
                  <span className="text-xs font-semibold text-slate-500 mr-1">Đang chọn:</span>
                  {breadcrumbSegments.map((seg, idx) => (
                    <React.Fragment key={idx}>
                      {idx > 0 ? (
                        <ChevronRight className="w-4 h-4 text-teal-600 shrink-0" />
                      ) : null}
                      <span className="rounded-lg bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-teal-950">
                        {seg}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  Bước 1: Em hãy chọn Khối lớp bên dưới (hoặc gõ tìm nhanh tên đề).
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1 sm:w-64">
                <input
                  id="quick-exam-search"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Tìm nhanh tên đề, mã đề..."
                  aria-label="Tìm nhanh tên đề hoặc mã đề"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
                />
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>

              {hasAnySelection ? (
                <button
                  type="button"
                  onClick={resetAllSelections}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Chọn lại từ đầu
                </button>
              ) : null}
            </div>
          </div>

          {/* BƯỚC 1: CHỌN LỚP / KHỐI (1 cột dọc dễ bấm trên màn hình rất nhỏ hoặc lưới 2 cột rộng rãi trên điện thoại, 7 cột trên máy tính) */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-extrabold">
                1
              </span>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Chọn lớp / khối
              </h2>
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {GRADES.map((g) => {
                const count = filterTree[g]?.totalCount || 0;
                const isSelected = grade === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleSelectGrade(g)}
                    className={`flex items-center justify-between sm:flex-col sm:justify-center gap-1 rounded-xl border px-4 py-3 text-left sm:text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'border-teal-600 bg-teal-600 text-white shadow-xs ring-2 ring-teal-600/30'
                        : count > 0
                        ? 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 hover:bg-teal-50/40'
                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-base font-extrabold">Toán {g}</span>
                    <span
                      className={`text-xs font-semibold ${
                        isSelected
                          ? 'text-teal-100'
                          : count > 0
                          ? 'text-teal-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {count} đề mở
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BƯỚC 2: CHỌN LOẠI NỘI DUNG (Ôn tập thường xuyên vs Kiểm tra định kỳ) */}
          {grade ? (
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-extrabold">
                  2
                </span>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Chọn loại nội dung cần làm (Toán {grade})
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectCategory('regular')}
                  className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    contentCategory === 'regular'
                      ? 'border-teal-600 bg-teal-50/80 ring-2 ring-teal-600'
                      : 'border-slate-300 bg-white hover:border-teal-400 hover:bg-slate-50'
                  }`}
                >
                  <div className="rounded-xl bg-teal-600/10 p-2.5 text-teal-700 shrink-0">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-extrabold text-slate-900">
                        Ôn tập thường xuyên
                      </span>
                      <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-900 shrink-0">
                        {currentGradeMeta?.regularCount || 0} đề
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      Chọn theo từng Chương và từng Bài học trên lớp.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectCategory('periodic')}
                  className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    contentCategory === 'periodic'
                      ? 'border-teal-600 bg-teal-50/80 ring-2 ring-teal-600'
                      : 'border-slate-300 bg-white hover:border-teal-400 hover:bg-slate-50'
                  }`}
                >
                  <div className="rounded-xl bg-indigo-600/10 p-2.5 text-indigo-700 shrink-0">
                    <CalendarCheck2 className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-extrabold text-slate-900">
                        Kiểm tra định kỳ
                      </span>
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-900 shrink-0">
                        {currentGradeMeta?.periodicCount || 0} đề
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      Đề ôn tập & thi Giữa kỳ I, Cuối kỳ I, Giữa kỳ II, Cuối kỳ II.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          ) : null}

          {/* BƯỚC 3A: NẾU CHỌN ÔN TẬP THƯỜNG XUYÊN -> CHỌN CHƯƠNG (không hiện chương rỗng) -> CHỌN BÀI */}
          {grade && contentCategory === 'regular' ? (
            <div className="space-y-4 border-t border-slate-100 pt-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-extrabold">
                    3
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Chọn chương (Toán {grade})
                  </h3>
                </div>

                {nonEmptyChapters.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                    Khối {grade} hiện chưa có đề Ôn tập thường xuyên nào được mở. Em có thể xem mục{' '}
                    <button
                      type="button"
                      onClick={() => handleSelectCategory('periodic')}
                      className="font-bold text-teal-700 underline cursor-pointer"
                    >
                      Kiểm tra định kỳ
                    </button>{' '}
                    hoặc chọn khối khác.
                  </div>
                ) : (
                  /* Trên điện thoại: từng ô chọn xếp dọc 1 cột vừa khít chiều ngang màn hình */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {nonEmptyChapters.map((chap) => {
                      const active = chapterName === chap.chapterName;
                      return (
                        <button
                          key={chap.chapterName}
                          type="button"
                          onClick={() => handleSelectChapter(chap.chapterName)}
                          className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-teal-600 bg-teal-600 text-white font-bold shadow-xs'
                              : 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 hover:bg-teal-50/40 font-semibold'
                          }`}
                        >
                          <span className="text-sm sm:text-base leading-snug">
                            {chap.chapterName}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {chap.examCount} đề
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* BƯỚC 4: CHỌN BÀI TRONG CHƯƠNG (chỉ hiển thị bài có đề + nút Tất cả bài trong chương) */}
              {chapterName && selectedChapterMeta ? (
                <div className="space-y-2.5 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-extrabold">
                      4
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      Chọn bài trong chương
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setLessonName('__ALL__')}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                        lessonName === '__ALL__' || !lessonName
                          ? 'border-teal-600 bg-teal-600 text-white font-bold shadow-xs'
                          : 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 font-semibold'
                      }`}
                    >
                      <span className="text-sm sm:text-base">
                        Tất cả bài trong chương
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          lessonName === '__ALL__' || !lessonName
                            ? 'bg-white/20 text-white'
                            : 'bg-teal-50 text-teal-800'
                        }`}
                      >
                        {selectedChapterMeta.examCount} đề
                      </span>
                    </button>

                    {nonEmptyLessons.map((les) => {
                      const active = lessonName === les.lessonName;
                      return (
                        <button
                          key={les.lessonName}
                          type="button"
                          onClick={() => setLessonName(les.lessonName)}
                          className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-teal-600 bg-teal-600 text-white font-bold shadow-xs'
                              : 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 hover:bg-teal-50/40 font-semibold'
                          }`}
                        >
                          <span className="text-sm sm:text-base leading-snug">
                            {les.lessonName}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {les.examCount} đề
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* BƯỚC 3B: NẾU CHỌN KIỂM TRA ĐỊNH KỲ -> CHỌN GKI / CKI / GKII / CKII */}
          {grade && contentCategory === 'periodic' ? (
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-extrabold">
                  3
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Chọn kỳ kiểm tra định kỳ (Toán {grade})
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {PERIODIC_TERMS.map((term) => {
                  const cnt = currentGradeMeta?.periodicCounts?.[term] || 0;
                  const active = periodicTerm === term;
                  return (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setPeriodicTerm(term)}
                      className={`w-full flex items-center justify-between sm:flex-col sm:items-start gap-2 rounded-xl border px-4 py-3.5 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-teal-600 bg-teal-600 text-white shadow-xs ring-2 ring-teal-600/30'
                          : cnt > 0
                          ? 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 hover:bg-teal-50/40'
                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-sm sm:text-base font-extrabold">
                        {PERIODIC_TERM_LABELS[term]}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : cnt > 0
                            ? 'bg-indigo-50 text-indigo-800'
                            : 'bg-slate-200/70 text-slate-500'
                        }`}
                      >
                        {cnt} đề
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </search>

        {/* Filtered Exam Cards Grid */}
        <section aria-labelledby="exam-list-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 id="exam-list-heading" className="text-lg font-bold text-slate-900">
              {breadcrumbSegments.length > 0
                ? `Đề phù hợp (${exams.length})`
                : `Tất cả đề đang mở (${exams.length})`}
            </h2>
          </div>

          {loading ? (
            <div
              role="status"
              className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500"
            >
              Đang tải danh sách đề...
            </div>
          ) : exams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 sm:p-12 text-center space-y-3">
              <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-base font-bold text-slate-800">
                Chưa có đề nào đang mở cho lựa chọn này
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Em có thể bấm <strong>Chọn lại từ đầu</strong> để xem các chương hoặc kỳ kiểm tra khác.
              </p>
              {hasAnySelection ? (
                <button
                  type="button"
                  onClick={resetAllSelections}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Xem tất cả đề đang mở
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {exams.map((exam) => {
                const classificationSubtitle =
                  exam.contentCategory === 'periodic' && exam.periodicTerm
                    ? PERIODIC_TERM_LABELS[exam.periodicTerm]
                    : exam.contentCategory === 'regular'
                    ? [exam.chapterName, exam.lessonName].filter(Boolean).join(' • ') ||
                      exam.topic
                    : exam.topic;

                return (
                  <article
                    key={exam.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:shadow-md hover:border-teal-400 transition-all"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <span className="inline-flex items-center rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 border border-teal-200">
                          {exam.grade ? `Toán ${exam.grade}` : 'Môn Toán'}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            exam.contentCategory === 'periodic'
                              ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {exam.contentCategory === 'periodic' && exam.periodicTerm
                            ? PERIODIC_TERM_LABELS[exam.periodicTerm]
                            : 'Ôn tập thường xuyên'}
                        </span>
                      </div>

                      <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                        {exam.title}
                      </h3>

                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {classificationSubtitle}
                      </p>

                      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-700 border-t border-slate-100 pt-3">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Clock className="w-4 h-4 text-teal-600" aria-hidden="true" />
                          {exam.durationMinutes} phút
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <BookCheck className="w-4 h-4 text-teal-600" aria-hidden="true" />
                          {exam.questionCount} câu ({exam.totalPoints} đ)
                        </span>
                      </div>
                    </div>

                    <div className="mt-5">
                      <Link
                        href={`/de/${exam.id}`}
                        className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-sm sm:text-base font-bold text-white hover:bg-teal-700 transition-colors"
                      >
                        Chọn đề & Vào làm bài
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
