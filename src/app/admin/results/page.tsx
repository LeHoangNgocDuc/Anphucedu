'use client';

import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Award,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  RotateCcw,
  Save,
  TrendingDown,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { RichBlocks } from '@/components/RichBlocks';
import type {
  ChoiceItem,
  ContentBlock,
  GradeCurriculumMeta,
  SubStatementItem,
} from '@/lib/types';

interface AttemptRow {
  attempt_id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  class_name: string;
  exam_id: string;
  exam_code: string;
  exam_title: string;
  grade: string;
  content_category: string;
  periodic_term: string | null;
  chapter_name: string | null;
  lesson_name: string | null;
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

interface FilterOptionsPayload {
  grades: Array<{
    grade: string;
    title: string;
    ppctVerified: boolean;
    ppctStatusLabel: string;
    examCount: number;
  }>;
  classes: string[];
  categoryCounts: { regular: number; periodic: number; total: number };
  chapters: Array<{
    chapterId: string;
    chapterNumber: number;
    chapterName: string;
    semester: number | null;
    examCount: number;
  }>;
  lessons: Array<{
    lessonId: string;
    lessonCode: string;
    lessonName: string;
    weeks: string | null;
    periods: number | null;
    lessonType: string;
    examCount: number;
  }>;
  periodicTerms: Array<{ term: string; label: string; examCount: number }>;
  exams: Array<{
    id: string;
    examCode: string;
    title: string;
    grade: string;
    contentCategory: string;
    periodicTerm: string | null;
    chapterId: string | null;
    chapterName: string | null;
    lessonId: string | null;
    lessonName: string | null;
    versionNumber: number;
    attemptCount: number;
  }>;
}

const PERIODIC_LABELS: Record<string, string> = {
  GKI: 'Giữa học kì I (GKI)',
  CKI: 'Cuối học kì I (CKI)',
  GKII: 'Giữa học kì II (GKII)',
  CKII: 'Cuối học kì II (CKII)',
};

export default function AdminResultsPage() {
  const detailDialogRef = useRef<HTMLDialogElement | null>(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const filterHeadingId = useId();
  const tableCaptionId = useId();

  // 6-step Hierarchical Filters + Grading & Sort State
  const [grade, setGrade] = useState('');
  const [className, setClassName] = useState('');
  const [contentCategory, setContentCategory] = useState<'' | 'regular' | 'periodic'>('');
  const [chapterId, setChapterId] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [periodicTerm, setPeriodicTerm] = useState('');
  const [examId, setExamId] = useState('');
  const [studentInput, setStudentInput] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [gradingStatus, setGradingStatus] = useState('');
  const [sortBy, setSortBy] = useState<
    'submitted_at' | 'total_score' | 'student_name' | 'class_name' | 'exam_title' | 'attempt_number'
  >('submitted_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [urlHydrated, setUrlHydrated] = useState(false);

  // Server Payload State
  const [items, setItems] = useState<AttemptRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [curriculumMeta, setCurriculumMeta] = useState<GradeCurriculumMeta | null>(null);
  const [summary, setSummary] = useState({
    totalAttempts: 0,
    distinctStudentCount: 0,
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
      maxScaled10: number;
      pendingEssayCount: number;
    }>
  >([]);
  const [mostMissed, setMostMissed] = useState<
    Array<{
      questionId: string;
      partLabel: string;
      questionLabel: string;
      questionType: string;
      examId: string;
      examCode: string;
      examTitle: string;
      versionNumber: number;
      totalAnswered: number;
      wrongCount: number;
      wrongRatePercent: number;
      avgEarnedPoints: number;
      avgLostPoints: number;
      maxPoints: number;
    }>
  >([]);
  const [filterOptions, setFilterOptions] = useState<FilterOptionsPayload>({
    grades: [],
    classes: [],
    categoryCounts: { regular: 0, periodic: 0, total: 0 },
    chapters: [],
    lessons: [],
    periodicTerms: [],
    exams: [],
  });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Detail modal state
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
        correctChoice: string | null;
        trueFalseKeys: Record<string, boolean> | null;
        acceptedShortAnswers: string[] | null;
      } | null;
      studentAnswer: {
        selectedChoice: string | null;
        trueFalseAnswers: Record<string, boolean> | null;
        shortAnswerRaw: string;
        essayText: string;
        earnedPoints: number;
        teacherComment: string;
      } | null;
    }>;
  } | null>(null);
  const [essayGrades, setEssayGrades] = useState<
    Record<string, { earnedPoints: number; teacherComment: string }>
  >({});
  const [savingGrades, setSavingGrades] = useState(false);

  // Hydrate initial filter state from URL query params (Section VI.3)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setGrade(sp.get('grade') || '');
    setClassName(sp.get('className') || '');
    const cat = sp.get('contentCategory') || '';
    setContentCategory(cat === 'regular' || cat === 'periodic' ? cat : '');
    setChapterId(sp.get('chapterId') || '');
    setLessonId(sp.get('lessonId') || '');
    setPeriodicTerm(sp.get('periodicTerm') || '');
    setExamId(sp.get('examId') || '');
    const sq = sp.get('studentQuery') || '';
    setStudentInput(sq);
    setStudentQuery(sq);
    setGradingStatus(sp.get('gradingStatus') || '');
    const sb = sp.get('sortBy');
    if (
      sb === 'submitted_at' ||
      sb === 'total_score' ||
      sb === 'student_name' ||
      sb === 'class_name' ||
      sb === 'exam_title' ||
      sb === 'attempt_number'
    ) {
      setSortBy(sb);
    }
    const sd = sp.get('sortDir');
    if (sd === 'asc' || sd === 'desc') setSortDir(sd);
    const p = Number(sp.get('page') || '1');
    if (Number.isFinite(p) && p >= 1) setPage(p);
    const ps = Number(sp.get('pageSize') || '20');
    if (Number.isFinite(ps) && ps >= 10) setPageSize(ps);
    setUrlHydrated(true);
  }, []);

  // Debounce keyword search (Step 6) without blocking dropdown selects
  useEffect(() => {
    if (!urlHydrated) return;
    const t = setTimeout(() => {
      setStudentQuery(studentInput.trim());
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [studentInput, urlHydrated]);

  const buildQueryParams = useCallback(
    (includePaging = true) => {
      const sp = new URLSearchParams();
      if (grade) sp.set('grade', grade);
      if (className) sp.set('className', className);
      if (contentCategory) sp.set('contentCategory', contentCategory);
      if (contentCategory === 'periodic' && periodicTerm) sp.set('periodicTerm', periodicTerm);
      if (contentCategory !== 'periodic' && chapterId) sp.set('chapterId', chapterId);
      if (contentCategory !== 'periodic' && lessonId) sp.set('lessonId', lessonId);
      if (examId) sp.set('examId', examId);
      if (studentQuery) sp.set('studentQuery', studentQuery);
      if (gradingStatus) sp.set('gradingStatus', gradingStatus);
      if (sortBy !== 'submitted_at') sp.set('sortBy', sortBy);
      if (sortDir !== 'desc') sp.set('sortDir', sortDir);
      if (includePaging) {
        if (page > 1) sp.set('page', String(page));
        if (pageSize !== 20) sp.set('pageSize', String(pageSize));
      }
      return sp;
    },
    [
      grade,
      className,
      contentCategory,
      periodicTerm,
      chapterId,
      lessonId,
      examId,
      studentQuery,
      gradingStatus,
      sortBy,
      sortDir,
      page,
      pageSize,
    ]
  );

  // Persist current filters to URL
  useEffect(() => {
    if (!urlHydrated) return;
    const sp = buildQueryParams(true);
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [buildQueryParams, urlHydrated]);

  const loadResults = useCallback(async () => {
    if (!urlHydrated) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setFetchError('');
    try {
      const sp = buildQueryParams(true);
      const resp = await fetch(`/api/admin/results?${sp.toString()}`, {
        signal: controller.signal,
      });
      if (resp.status === 401) {
        return;
      }
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Không tải được dữ liệu kết quả.');
      }
      const data = await resp.json();
      if (seq !== requestSeqRef.current) return;

      setItems(data.items || []);
      setTotal(Number(data.total || 0));
      setTotalPages(Number(data.totalPages || 1));
      setCurriculumMeta(data.curriculumMeta || null);
      setSummary(
        data.summary || {
          totalAttempts: 0,
          distinctStudentCount: 0,
          avgScaled10: 0,
          maxScaled10: 0,
          pendingEssayCount: 0,
        }
      );
      setClassBreakdown(data.classBreakdown || []);
      setMostMissed(data.mostMissedQuestions || []);
      if (data.filterOptions) {
        setFilterOptions(data.filterOptions);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      if (seq !== requestSeqRef.current) return;
      setFetchError((err as Error).message || 'Lỗi kết nối máy chủ.');
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [buildQueryParams, urlHydrated]);

  useEffect(() => {
    loadResults();
    const onAuthed = () => {
      loadResults();
    };
    window.addEventListener('anphuc:teacher-authenticated', onAuthed);
    return () => {
      window.removeEventListener('anphuc:teacher-authenticated', onAuthed);
      abortRef.current?.abort();
    };
  }, [loadResults]);

  // Hierarchical cascading change handlers (Section VI.1 — never leave contradictory filters)
  const handleGradeChange = (nextGrade: string) => {
    setGrade(nextGrade);
    setClassName('');
    setChapterId('');
    setLessonId('');
    setPeriodicTerm('');
    setExamId('');
    setPage(1);
  };

  const handleClassChange = (nextClass: string) => {
    setClassName(nextClass);
    setPage(1);
  };

  const handleCategoryChange = (nextCat: '' | 'regular' | 'periodic') => {
    setContentCategory(nextCat);
    setChapterId('');
    setLessonId('');
    setPeriodicTerm('');
    setExamId('');
    setPage(1);
  };

  const handleChapterChange = (nextChapterId: string) => {
    setChapterId(nextChapterId);
    setLessonId('');
    setExamId('');
    setPage(1);
  };

  const handleLessonChange = (nextLessonId: string) => {
    setLessonId(nextLessonId);
    setExamId('');
    setPage(1);
  };

  const handlePeriodicTermChange = (nextTerm: string) => {
    setPeriodicTerm(nextTerm);
    setExamId('');
    setPage(1);
  };

  const handleResetFilters = () => {
    setGrade('');
    setClassName('');
    setContentCategory('');
    setChapterId('');
    setLessonId('');
    setPeriodicTerm('');
    setExamId('');
    setStudentInput('');
    setStudentQuery('');
    setGradingStatus('');
    setSortBy('submitted_at');
    setSortDir('desc');
    setPage(1);
  };

  const toggleSort = (
    col: 'submitted_at' | 'total_score' | 'student_name' | 'class_name' | 'exam_title' | 'attempt_number'
  ) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'student_name' || col === 'class_name' || col === 'exam_title' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const csvExportUrl = () => {
    const sp = buildQueryParams(false);
    sp.set('format', 'csv');
    return `/api/admin/results?${sp.toString()}`;
  };

  // Live breadcrumb summary (Section V & VII)
  const scopeBreadcrumbs = useMemo(() => {
    const parts: string[] = [];
    parts.push(
      grade
        ? grade === 'TS10'
          ? 'Tuyển sinh vào 10'
          : grade === 'TNTHPT'
          ? 'Tốt nghiệp THPT'
          : `Toán ${grade}`
        : 'Tất cả khối'
    );
    parts.push(className ? `Lớp ${className}` : grade ? 'Tất cả lớp trong khối' : 'Tất cả lớp');
    parts.push(
      contentCategory === 'regular'
        ? 'Kiểm tra thường xuyên'
        : contentCategory === 'periodic'
        ? 'Kiểm tra định kỳ'
        : 'Tất cả loại kiểm tra'
    );
    if (contentCategory === 'periodic') {
      parts.push(periodicTerm ? PERIODIC_LABELS[periodicTerm] || periodicTerm : 'Tất cả các kỳ');
    } else if (chapterId || lessonId) {
      const ch = filterOptions.chapters.find((c) => c.chapterId === chapterId);
      if (ch) parts.push(ch.chapterName);
      const les = filterOptions.lessons.find((l) => l.lessonId === lessonId);
      if (les) parts.push(les.lessonName);
    }
    if (examId) {
      const ex = filterOptions.exams.find((e) => e.id === examId);
      parts.push(ex ? `[${ex.examCode}] ${ex.title}` : 'Đề đã chọn');
    } else {
      parts.push('Tất cả đề phù hợp');
    }
    if (studentQuery) parts.push(`HS: "${studentQuery}"`);
    return parts;
  }, [
    grade,
    className,
    contentCategory,
    periodicTerm,
    chapterId,
    lessonId,
    examId,
    studentQuery,
    filterOptions,
  ]);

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

  const renderSortIcon = (col: typeof sortBy) => {
    if (sortBy !== col) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
    );
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        {/* Page Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-bold text-teal-800 mb-2">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Đồng bộ cây đề PPCT V5.7
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Kết quả & Thống kê Học tập
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Lọc phân cấp theo Khối → Lớp → Loại kiểm tra → Chương/Bài (hoặc GKI–CKII) → Tên đề → Học sinh
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/admin/curriculum"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 transition-colors"
            >
              Kiểm tra chuẩn PPCT
            </Link>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Đặt lại bộ lọc
            </button>
            <a
              href={csvExportUrl()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Xuất CSV theo phạm vi
            </a>
          </div>
        </header>

        {/* PPCT Grade Status Warning Banner (Section II.3) */}
        {curriculumMeta && !curriculumMeta.ppctVerified ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-bold">
                  {curriculumMeta.title}: {curriculumMeta.ppctStatusLabel}.
                </span>{' '}
                <span>{curriculumMeta.warningNote || curriculumMeta.ppctSource}</span>
              </div>
            </div>
            <Link
              href={`/admin/curriculum?grade=${encodeURIComponent(curriculumMeta.grade)}`}
              className="rounded-lg bg-amber-700 hover:bg-amber-800 px-3 py-1.5 text-xs font-bold text-white shrink-0"
            >
              Tải lên / Xác nhận PPCT
            </Link>
          </div>
        ) : null}

        {/* 6-Step Hierarchical Filter Panel */}
        <search aria-labelledby={filterHeadingId}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setStudentQuery(studentInput.trim());
              setPage(1);
            }}
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <h2 id={filterHeadingId} className="text-sm font-bold text-slate-900">
                  Bộ lọc phân cấp 6 bước
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Thay đổi cấp trên sẽ tự động làm sạch bộ lọc cấp dưới để tránh mâu thuẫn dữ liệu
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {/* BƯỚC 1: CHỌN KHỐI */}
              <div>
                <label htmlFor="filter-grade" className="block text-xs font-bold text-slate-700 mb-1">
                  Bước 1 · Chọn Khối
                </label>
                <select
                  id="filter-grade"
                  name="grade"
                  value={grade}
                  onChange={(e) => handleGradeChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Tất cả khối đang hoạt động</option>
                  {filterOptions.grades.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.title} ({g.examCount} đề){!g.ppctVerified ? ' · Chưa xác nhận PPCT' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* BƯỚC 2: CHỌN LỚP (LỌC THEO KHỐI) */}
              <div>
                <label htmlFor="filter-class" className="block text-xs font-bold text-slate-700 mb-1">
                  Bước 2 · Chọn Lớp {grade ? `(thuộc ${grade})` : ''}
                </label>
                <select
                  id="filter-class"
                  name="className"
                  value={className}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">
                    {grade ? `Tất cả lớp trong khối ${grade}` : 'Tất cả lớp'}
                  </option>
                  {filterOptions.classes.map((c) => (
                    <option key={c} value={c}>
                      Lớp {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* BƯỚC 3: LOẠI KIỂM TRA */}
              <div>
                <label htmlFor="filter-category" className="block text-xs font-bold text-slate-700 mb-1">
                  Bước 3 · Loại kiểm tra
                </label>
                <select
                  id="filter-category"
                  name="contentCategory"
                  value={contentCategory}
                  onChange={(e) =>
                    handleCategoryChange(e.target.value as '' | 'regular' | 'periodic')
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">
                    Tất cả loại ({filterOptions.categoryCounts.total} đề)
                  </option>
                  <option value="regular">
                    Kiểm tra thường xuyên ({filterOptions.categoryCounts.regular} đề)
                  </option>
                  <option value="periodic">
                    Kiểm tra định kỳ ({filterOptions.categoryCounts.periodic} đề)
                  </option>
                </select>
              </div>

              {/* BƯỚC 4A / 4B: PHÂN NHÁNH THEO LOẠI KIỂM TRA */}
              {contentCategory === 'periodic' ? (
                <div>
                  <label
                    htmlFor="filter-periodic-term"
                    className="block text-xs font-bold text-slate-700 mb-1"
                  >
                    Bước 4 · Kỳ kiểm tra định kỳ
                  </label>
                  <select
                    id="filter-periodic-term"
                    name="periodicTerm"
                    value={periodicTerm}
                    onChange={(e) => handlePeriodicTermChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">Tất cả các kỳ (GKI / CKI / GKII / CKII)</option>
                    {filterOptions.periodicTerms.map((pt) => (
                      <option key={pt.term} value={pt.term}>
                        {pt.label} ({pt.examCount} đề)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="filter-chapter"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Bước 4A · Chương (theo PPCT)
                    </label>
                    <select
                      id="filter-chapter"
                      name="chapterId"
                      disabled={!grade || contentCategory !== 'regular'}
                      value={chapterId}
                      onChange={(e) => handleChapterChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">
                        {!grade
                          ? 'Chọn Khối ở Bước 1 trước'
                          : contentCategory !== 'regular'
                          ? 'Chọn Kiểm tra thường xuyên ở Bước 3'
                          : 'Tất cả chương trong khối'}
                      </option>
                      {filterOptions.chapters.map((ch) => (
                        <option key={ch.chapterId} value={ch.chapterId}>
                          {ch.chapterName} ({ch.examCount} đề)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="filter-lesson"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Bước 4B · Bài học (theo PPCT)
                    </label>
                    <select
                      id="filter-lesson"
                      name="lessonId"
                      disabled={!chapterId || contentCategory !== 'regular'}
                      value={lessonId}
                      onChange={(e) => handleLessonChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">
                        {!chapterId
                          ? 'Chọn Chương ở Bước 4A trước'
                          : 'Tất cả bài trong chương'}
                      </option>
                      {filterOptions.lessons.map((les) => (
                        <option key={les.lessonId} value={les.lessonId}>
                          {les.lessonName} ({les.examCount} đề)
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* BƯỚC 5: TÊN ĐỀ */}
              <div className={contentCategory === 'periodic' ? 'sm:col-span-2 lg:col-span-2' : ''}>
                <label htmlFor="filter-exam" className="block text-xs font-bold text-slate-700 mb-1">
                  Bước 5 · Chọn Tên đề ({filterOptions.exams.length} đề phù hợp)
                </label>
                <select
                  id="filter-exam"
                  name="examId"
                  value={examId}
                  onChange={(e) => {
                    setExamId(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">
                    Tất cả đề phù hợp ({filterOptions.exams.length} đề)
                  </option>
                  {filterOptions.exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      [{ex.examCode}] {ex.title} (v{ex.versionNumber} · {ex.attemptCount} lượt)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* BƯỚC 6: TÌM HỌC SINH + TRẠNG THÁI CHẤM TRONG PHẠM VI */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-slate-100">
              <div className="sm:col-span-2">
                <label
                  htmlFor="filter-student"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Bước 6 · Tìm Học sinh / Mã HS (chỉ tìm trong phạm vi đang lọc)
                </label>
                <div className="flex gap-2">
                  <input
                    id="filter-student"
                    name="studentQuery"
                    type="search"
                    value={studentInput}
                    onChange={(e) => setStudentInput(e.target.value)}
                    placeholder="Nhập họ tên hoặc mã HS trong phạm vi..."
                    spellCheck={false}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-sm font-bold text-white cursor-pointer shrink-0"
                  >
                    Lọc ngay
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="filter-grading-status"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Trạng thái chấm điểm
                </label>
                <select
                  id="filter-grading-status"
                  name="gradingStatus"
                  value={gradingStatus}
                  onChange={(e) => {
                    setGradingStatus(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="graded">Đã chấm xong</option>
                  <option value="pending_essay">Chờ chấm Tự luận</option>
                </select>
              </div>
            </div>

            {/* Scope Breadcrumb Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-700">
                <span className="font-bold text-slate-900">Phạm vi thống kê:</span>
                {scopeBreadcrumbs.map((seg, idx) => (
                  <React.Fragment key={`${seg}-${idx}`}>
                    {idx > 0 ? <span className="text-slate-400">→</span> : null}
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-800">
                      {seg}
                    </span>
                  </React.Fragment>
                ))}
              </div>
              <span className="font-semibold text-teal-800 tabular-nums">
                {loading ? 'Đang tải...' : `${total} lượt nộp khớp`}
              </span>
            </div>
          </form>
        </search>

        {fetchError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={loadResults}
              className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : null}

        {/* 5 Synchronized KPI Summary Cards (Distinguishes Attempts vs Distinct Students) */}
        <section aria-label="Chỉ số tổng hợp theo bộ lọc" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Tổng lượt nộp</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {summary.totalAttempts}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Tính mọi lượt làm hợp lệ</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Học sinh tham gia</div>
            <div className="text-2xl font-extrabold text-sky-700 mt-1 tabular-nums">
              {summary.distinctStudentCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Số học sinh duy nhất</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Điểm TB (thang 10)</div>
            <div className="text-2xl font-extrabold text-teal-700 mt-1 tabular-nums">
              {summary.avgScaled10}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Theo các lượt đã lọc</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500 flex items-center gap-1">
              <Award className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              Điểm cao nhất
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {summary.maxScaled10}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Quy đổi thang 10</div>
          </div>

          <button
            type="button"
            onClick={() => {
              setGradingStatus((cur) => (cur === 'pending_essay' ? '' : 'pending_essay'));
              setPage(1);
            }}
            className={`col-span-2 md:col-span-1 rounded-2xl border p-4 text-left shadow-sm transition-colors cursor-pointer ${
              gradingStatus === 'pending_essay'
                ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-200'
                : 'border-slate-200 bg-white hover:border-amber-300'
            }`}
          >
            <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
              <span>Chờ chấm Tự luận</span>
              {gradingStatus === 'pending_essay' ? (
                <span className="text-[10px] font-bold text-amber-800">Đang lọc</span>
              ) : null}
            </div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
              {summary.pendingEssayCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Nhấn để lọc bài chờ chấm</div>
          </button>
        </section>

        {/* Class Breakdown & Most-Missed Questions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3">
              <Users className="w-5 h-5 text-teal-600" aria-hidden="true" />
              Thống kê theo lớp {grade ? `(Khối ${grade})` : ''}
            </h2>
            {classBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                Chưa có bài nộp nào thuộc phạm vi lớp/đề đang chọn.
              </p>
            ) : (
              <div className="space-y-2.5">
                {classBreakdown.map((c) => {
                  const isActiveClass = className === c.className;
                  return (
                    <button
                      key={c.className}
                      type="button"
                      onClick={() =>
                        handleClassChange(isActiveClass ? '' : c.className)
                      }
                      className={`w-full flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm text-left transition-colors cursor-pointer ${
                        isActiveClass
                          ? 'border-teal-600 bg-teal-50/70'
                          : 'border-slate-100 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <div>
                        <span className="font-bold text-slate-900">Lớp {c.className}</span>
                        <span className="text-xs text-slate-500 ml-2 tabular-nums">
                          {c.studentCount} HS · {c.attemptCount} lượt nộp
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-xs text-slate-500">
                          Max: <strong className="text-emerald-700">{c.maxScaled10}</strong>
                        </span>
                        <span className="font-bold text-teal-700">ĐTB: {c.avgScaled10}</span>
                        {c.pendingEssayCount > 0 ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            {c.pendingEssayCount} chờ TL
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3">
              <TrendingDown className="w-5 h-5 text-rose-600" aria-hidden="true" />
              Câu hỏi nhiều học sinh làm sai (theo phạm vi lọc)
            </h2>
            {mostMissed.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                Không có câu sai trong phạm vi lọc hiện tại hoặc chưa có dữ liệu chấm tự động.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {mostMissed.map((m) => (
                  <div
                    key={`${m.examId}-${m.versionNumber}-${m.questionId}`}
                    className="rounded-xl border border-slate-100 bg-rose-50/40 px-3.5 py-2.5 text-xs sm:text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {m.partLabel} · {m.questionLabel}
                      </span>
                      <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-xs font-bold tabular-nums shrink-0">
                        Sai {m.wrongRatePercent}% ({m.wrongCount}/{m.totalAnswered})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mt-1">
                      <span className="truncate max-w-[70%]">
                        [{m.examCode}] {m.examTitle} (v{m.versionNumber})
                      </span>
                      <span className="tabular-nums">
                        Mất TB: {m.avgLostPoints}/{m.maxPoints} đ
                        {m.totalAnswered < 3 ? ' · Mẫu nhỏ' : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Results Table Region (Modern Web Guidance responsive-table + sortable-table) */}
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <h2 id={tableCaptionId} className="text-sm font-bold text-slate-900">
              Bảng điểm chi tiết ({total} lượt nộp)
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="page-size-select" className="text-slate-600 font-medium">
                Hiển thị:
              </label>
              <select
                id="page-size-select"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
              >
                <option value={20}>20 dòng</option>
                <option value={50}>50 dòng</option>
                <option value={100}>100 dòng</option>
              </select>
            </div>
          </div>

          <div
            className="table-region"
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
          >
            {loading && items.length === 0 ? (
              <div className="p-8 text-center text-slate-500">Đang tải bảng kết quả...</div>
            ) : items.length === 0 ? (
              <div className="p-10 text-center space-y-2 text-slate-500 text-sm">
                <p>Không có lượt nộp nào khớp với phạm vi bộ lọc 6 bước đang chọn.</p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Xem tất cả kết quả
                </button>
              </div>
            ) : (
              <table className="w-full min-w-[920px] text-sm text-left border-collapse">
                <caption className="sr-only">
                  Bảng điểm chi tiết theo bộ lọc phân cấp PPCT
                </caption>
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600 sticky top-0 z-10">
                  <tr>
                    <th scope="col" className="px-3 py-3 text-center w-12">
                      STT
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortBy === 'student_name'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className="p-0"
                    >
                      <button
                        type="button"
                        aria-description="Nhấn để sắp xếp theo họ tên học sinh"
                        onClick={() => toggleSort('student_name')}
                        className="w-full px-3.5 py-3 flex items-center gap-1.5 font-bold uppercase text-left hover:bg-slate-100 cursor-pointer"
                      >
                        Học sinh
                        {renderSortIcon('student_name')}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortBy === 'class_name'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className="p-0"
                    >
                      <button
                        type="button"
                        aria-description="Nhấn để sắp xếp theo lớp"
                        onClick={() => toggleSort('class_name')}
                        className="w-full px-3.5 py-3 flex items-center gap-1.5 font-bold uppercase text-left hover:bg-slate-100 cursor-pointer"
                      >
                        Lớp
                        {renderSortIcon('class_name')}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortBy === 'exam_title'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className="p-0"
                    >
                      <button
                        type="button"
                        aria-description="Nhấn để sắp xếp theo tên đề"
                        onClick={() => toggleSort('exam_title')}
                        className="w-full px-3.5 py-3 flex items-center gap-1.5 font-bold uppercase text-left hover:bg-slate-100 cursor-pointer"
                      >
                        Đề & Phân loại
                        {renderSortIcon('exam_title')}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortBy === 'attempt_number'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className="p-0"
                    >
                      <button
                        type="button"
                        aria-description="Nhấn để sắp xếp theo lần làm"
                        onClick={() => toggleSort('attempt_number')}
                        className="w-full px-3 py-3 flex items-center justify-center gap-1 font-bold uppercase hover:bg-slate-100 cursor-pointer"
                      >
                        Lần
                        {renderSortIcon('attempt_number')}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortBy === 'total_score'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className="p-0"
                    >
                      <button
                        type="button"
                        aria-description="Nhấn để sắp xếp theo điểm"
                        onClick={() => toggleSort('total_score')}
                        className="w-full px-3.5 py-3 flex items-center justify-end gap-1.5 font-bold uppercase hover:bg-slate-100 cursor-pointer"
                      >
                        Điểm
                        {renderSortIcon('total_score')}
                      </button>
                    </th>
                    <th scope="col" className="px-3.5 py-3">
                      Trạng thái
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortBy === 'submitted_at'
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                      className="p-0"
                    >
                      <button
                        type="button"
                        aria-description="Nhấn để sắp xếp theo thời gian nộp"
                        onClick={() => toggleSort('submitted_at')}
                        className="w-full px-3.5 py-3 flex items-center gap-1.5 font-bold uppercase text-left hover:bg-slate-100 cursor-pointer"
                      >
                        Nộp lúc
                        {renderSortIcon('submitted_at')}
                      </button>
                    </th>
                    <th scope="col" className="px-3.5 py-3 text-right">
                      Chi tiết
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((r, idx) => {
                    const rowStt = (page - 1) * pageSize + idx + 1;
                    const max = r.max_score || 10;
                    const scaled = Number((((r.total_score || 0) / max) * 10).toFixed(2));
                    const isPending = r.grading_status === 'pending_essay';
                    return (
                      <tr key={r.attempt_id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-3 py-3 text-center text-xs text-slate-500 tabular-nums">
                          {rowStt}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-bold text-slate-900">{r.student_name}</div>
                          <div className="text-xs text-slate-500 font-mono">{r.student_code}</div>
                        </td>
                        <td className="px-3.5 py-3 font-medium text-slate-700 whitespace-nowrap">
                          {r.class_name}
                        </td>
                        <td className="px-3.5 py-3 max-w-[300px]">
                          <div className="font-medium text-slate-900 line-clamp-1" title={r.exam_title}>
                            {r.exam_title}
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap gap-1.5 mt-0.5">
                            <span className="font-mono">{r.exam_code}</span>
                            <span>·</span>
                            <span>v{r.version_number}</span>
                            {r.grade ? <span>· Toán {r.grade}</span> : null}
                            {r.periodic_term ? (
                              <span className="text-indigo-700 font-semibold">{r.periodic_term}</span>
                            ) : r.lesson_name ? (
                              <span className="truncate max-w-[160px]" title={r.lesson_name}>
                                · {r.lesson_name}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center tabular-nums">Lần {r.attempt_number}</td>
                        <td className="px-3.5 py-3 text-right tabular-nums whitespace-nowrap">
                          <span className="font-extrabold text-teal-800">{scaled}</span>
                          <span className="text-xs text-slate-400"> / 10</span>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          {isPending ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                              <AlertCircle className="w-3 h-3" aria-hidden="true" />
                              Chờ chấm TL
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Đã chấm
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {r.submitted_at
                            ? new Date(r.submitted_at).toLocaleString('vi-VN')
                            : ''}
                        </td>
                        <td className="px-3.5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openAttemptDetail(r.attempt_id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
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
        </section>

        {totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-600 tabular-nums">
              Trang <strong>{page}</strong> / {totalPages} (tổng {total} lượt nộp)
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
            <X className="w-4 h-4" aria-hidden="true" />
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
                  <strong className="text-teal-700 tabular-nums">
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
                      <span className="font-bold text-teal-800 tabular-nums">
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
                    <Save className="w-4 h-4" aria-hidden="true" />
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
