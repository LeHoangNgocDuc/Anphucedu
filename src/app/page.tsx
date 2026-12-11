'use client';

import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  BookCheck,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  Folder,
  FolderKanban,
  FolderTree,
  GraduationCap,
  History,
  Layers,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  nodeUploadRound?: number;
  nodeTotalRounds?: number;
  nodeBatchUploadedAt?: string;
  attemptStatus: 'done' | 'in_progress' | 'not_started';
}

interface FullLessonNode {
  lessonCode: string;
  lessonName: string;
  examCount: number;
}

interface FullChapterNode {
  chapterNumber: number;
  chapterName: string;
  examCount: number;
  directExamCount: number;
  lessonsWithExamsCount: number;
  totalLessonsCount: number;
  lessons: FullLessonNode[];
}

interface GradeFilterMeta {
  totalCount: number;
  regularCount: number;
  periodicCount: number;
  unclassifiedCount?: number;
  unassignedChapterRegularCount?: number;
  periodicCounts: Record<PeriodicTerm, number>;
  fullChapters?: FullChapterNode[];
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

interface ExamUploadRoundGroup {
  roundNumber: number;
  uploadedAt: string;
  items: StudentExamItem[];
  doneCount: number;
}

const PERIODIC_TREE_NODES: Array<{
  term: PeriodicTerm;
  codeLabel: string;
  fullName: string;
}> = [
  { term: 'GKI', codeLabel: '1. GKI', fullName: 'Giữa học kỳ I' },
  { term: 'CKI', codeLabel: '2. CKI', fullName: 'Cuối học kỳ I' },
  { term: 'GKII', codeLabel: '3. GKII', fullName: 'Giữa học kỳ II' },
  { term: 'CKII', codeLabel: '4. CKII', fullName: 'Cuối học kỳ II' },
];

const GRADE_SUBTITLES: Record<string, string> = {
  TS10: 'Tuyển sinh vào 10',
  TNTHPT: 'Tốt nghiệp THPT QG',
};

function formatDateVi(isoStr: string | null | undefined): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function inferGradeFromClassName(className: string | null | undefined): string | null {
  const cls = (className || '').trim().toUpperCase();
  if (!cls) return null;
  if (cls === 'TS10') return 'TS10';
  if (cls === 'TNTHPT' || cls === 'TNTHPTQG') return 'TNTHPT';
  const m = cls.match(/^(1[0-2]|[6-9])/);
  return m ? m[1] : null;
}

function groupExamsIntoSequentialRounds(
  items: StudentExamItem[],
  roundSort: 'newest' | 'oldest',
  isExamDone: (ex: StudentExamItem) => boolean,
  useGradeLevelRound = false
): ExamUploadRoundGroup[] {
  if (items.length === 0) return [];

  if (useGradeLevelRound) {
    const roundMap = new Map<number, { uploadedAt: string; items: StudentExamItem[] }>();
    for (const ex of items) {
      const rNum = ex.uploadRound || 1;
      const ts = ex.batchUploadedAt || ex.uploadedAt;
      const cur = roundMap.get(rNum);
      if (!cur) {
        roundMap.set(rNum, { uploadedAt: ts, items: [ex] });
      } else {
        cur.items.push(ex);
        if (ts > cur.uploadedAt) cur.uploadedAt = ts;
      }
    }
    return Array.from(roundMap.entries())
      .sort((a, b) => (roundSort === 'newest' ? b[0] - a[0] : a[0] - b[0]))
      .map(([roundNumber, meta]) => {
        const sortedItems = [...meta.items].sort((a, b) =>
          a.title.localeCompare(b.title, 'vi', { numeric: true })
        );
        return {
          roundNumber,
          uploadedAt: meta.uploadedAt,
          items: sortedItems,
          doneCount: sortedItems.filter((it) => isExamDone(it)).length,
        };
      });
  }

  // Group chronologically by distinct uploadBatchKey within this specific tree node -> Lần 1, Lần 2, Lần 3...
  const batchMap = new Map<
    string,
    { earliestAt: string; latestAt: string; items: StudentExamItem[] }
  >();
  for (const ex of items) {
    const bKey = ex.uploadBatchKey || `exam_${ex.id}`;
    const ts = ex.nodeBatchUploadedAt || ex.uploadedAt;
    const cur = batchMap.get(bKey);
    if (!cur) {
      batchMap.set(bKey, { earliestAt: ts, latestAt: ts, items: [ex] });
    } else {
      cur.items.push(ex);
      if (ts < cur.earliestAt) cur.earliestAt = ts;
      if (ts > cur.latestAt) cur.latestAt = ts;
    }
  }

  const chronological = Array.from(batchMap.entries())
    .sort((a, b) =>
      a[1].earliestAt !== b[1].earliestAt
        ? a[1].earliestAt.localeCompare(b[1].earliestAt)
        : a[0].localeCompare(b[0])
    )
    .map(([, meta], idx) => {
      const sortedItems = [...meta.items].sort((a, b) =>
        a.title.localeCompare(b.title, 'vi', { numeric: true })
      );
      return {
        roundNumber: idx + 1,
        uploadedAt: meta.latestAt,
        items: sortedItems,
        doneCount: sortedItems.filter((it) => isExamDone(it)).length,
      };
    });

  return chronological.sort((a, b) =>
    roundSort === 'newest'
      ? b.roundNumber - a.roundNumber
      : a.roundNumber - b.roundNumber
  );
}

export default function StudentHomePage() {
  const [allExams, setAllExams] = useState<StudentExamItem[]>([]);
  const [filterTree, setFilterTree] = useState<Record<string, GradeFilterMeta>>({});
  const [myAttempts, setMyAttempts] = useState<MyAttemptItem[]>([]);
  const [localDoneIds, setLocalDoneIds] = useState<Set<string>>(new Set());
  const [studentSession, setStudentSession] = useState<{
    studentCode: string;
    fullName: string;
    className: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [grade, setGrade] = useState<string>('6');
  const hasUserSelectedGradeRef = useRef(false);
  const [roundSort, setRoundSort] = useState<'newest' | 'oldest'>('newest');
  const [q, setQ] = useState('');
  const [treeExpandMode, setTreeExpandMode] = useState<'default' | 'with_exams' | 'collapsed'>(
    'default'
  );
  const [treeResetSeed, setTreeResetSeed] = useState(0);

  // Restore saved grade & locally completed exam IDs
  useEffect(() => {
    try {
      const savedGrade = localStorage.getItem('nhd_selected_grade_v1');
      const normalizedSaved =
        savedGrade?.toUpperCase() === 'TNTHPTQG' ? 'TNTHPT' : savedGrade;
      if (
        normalizedSaved &&
        (ALL_GRADE_CODES as readonly string[]).includes(normalizedSaved)
      ) {
        hasUserSelectedGradeRef.current = true;
        setGrade(normalizedSaved);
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
      const resp = await fetch('/api/student/exams');
      if (resp.ok) {
        const data = await resp.json();
        const fetchedExams: StudentExamItem[] = data.exams || [];
        const fetchedTree: Record<string, GradeFilterMeta> = data.filterTree || {};
        const fetchedAttempts: MyAttemptItem[] = data.myAttempts || [];
        const fetchedSession = data.studentSession || null;

        setAllExams(fetchedExams);
        setFilterTree(fetchedTree);
        setMyAttempts(fetchedAttempts);
        setStudentSession(fetchedSession);

        // Auto-focus student's own grade or first grade that has open exams if they haven't picked yet
        if (!hasUserSelectedGradeRef.current) {
          const sessionGrade = inferGradeFromClassName(fetchedSession?.className);
          if (
            sessionGrade &&
            (ALL_GRADE_CODES as readonly string[]).includes(sessionGrade)
          ) {
            setGrade(sessionGrade);
          } else if ((fetchedTree['6']?.totalCount || 0) === 0) {
            const firstNonEmpty = ALL_GRADE_CODES.find(
              (g) => (fetchedTree[g]?.totalCount || 0) > 0
            );
            if (firstNonEmpty) setGrade(firstNonEmpty);
          }
        }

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
                localStorage.setItem(
                  'nhd_done_exams_v1',
                  JSON.stringify(Array.from(merged))
                );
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
  }, []);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const handleSelectGrade = (nextGrade: string) => {
    hasUserSelectedGradeRef.current = true;
    setGrade(nextGrade);
    setTreeExpandMode('default');
    setTreeResetSeed((s) => s + 1);
    try {
      localStorage.setItem('nhd_selected_grade_v1', nextGrade);
    } catch {
      // ignore
    }
  };

  const isExamDone = useCallback(
    (ex: StudentExamItem): boolean =>
      ex.attemptStatus === 'done' || localDoneIds.has(ex.id),
    [localDoneIds]
  );

  const normalizedQuery = q.trim().toLowerCase();
  const isSpecialExamGrade = grade === 'TS10' || grade === 'TNTHPT';

  // Filter exams belonging to active grade (and search query if typed)
  const gradeExams = useMemo(() => {
    return allExams.filter((ex) => {
      if (ex.grade !== grade) return false;
      if (normalizedQuery) {
        const hay = `${ex.title} ${ex.examCode} ${ex.chapterName || ''} ${ex.lessonName || ''} ${ex.periodicTerm || ''} ${ex.topic}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [allExams, grade, normalizedQuery]);

  const activeGradeMeta = filterTree[grade];
  const fullChapters = useMemo(
    () => activeGradeMeta?.fullChapters || [],
    [activeGradeMeta]
  );

  // Build tree model for Grades 6..12
  const regularTreeData = useMemo(() => {
    if (isSpecialExamGrade) {
      return {
        totalRegularExams: 0,
        chapters: [],
        generalUnassignedExams: [] as StudentExamItem[],
      };
    }

    const regularExams = gradeExams.filter((ex) => ex.contentCategory === 'regular');
    const unclassifiedExams = gradeExams.filter(
      (ex) => ex.contentCategory === 'unclassified'
    );

    const chapters = fullChapters
      .map((chap) => {
        const chapExams = regularExams.filter(
          (ex) => ex.chapterName === chap.chapterName
        );
        const directExams = chapExams.filter((ex) => !ex.lessonName);

        const lessons = chap.lessons
          .map((les) => {
            const lessonExams = chapExams.filter(
              (ex) => ex.lessonName === les.lessonName
            );
            const matchesLessonText = normalizedQuery
              ? `${chap.chapterName} ${les.lessonName}`
                  .toLowerCase()
                  .includes(normalizedQuery)
              : true;

            // Total published exams for this lesson (unfiltered by q when q is empty)
            const totalLessonExams = normalizedQuery
              ? lessonExams.length
              : les.examCount;

            return {
              lessonCode: les.lessonCode,
              lessonName: les.lessonName,
              examCount: totalLessonExams,
              exams: lessonExams,
              rounds: groupExamsIntoSequentialRounds(
                lessonExams,
                roundSort,
                isExamDone,
                false
              ),
              doneCount: lessonExams.filter((it) => isExamDone(it)).length,
              visibleInSearch:
                !normalizedQuery || lessonExams.length > 0 || matchesLessonText,
            };
          })
          .filter((l) => l.visibleInSearch);

        const directRounds = groupExamsIntoSequentialRounds(
          directExams,
          roundSort,
          isExamDone,
          false
        );

        const chapterTotalExams = normalizedQuery
          ? chapExams.length
          : chap.examCount;
        const lessonsWithExamsCount = lessons.filter((l) => l.examCount > 0).length;

        const visibleInSearch =
          !normalizedQuery ||
          chapExams.length > 0 ||
          lessons.length > 0 ||
          chap.chapterName.toLowerCase().includes(normalizedQuery);

        return {
          chapterNumber: chap.chapterNumber,
          chapterName: chap.chapterName,
          examCount: chapterTotalExams,
          lessonsWithExamsCount,
          totalLessonsCount: lessons.length,
          lessons,
          directExams,
          directRounds,
          visibleInSearch,
        };
      })
      .filter((c) => c.visibleInSearch);

    const generalUnassignedExams = [
      ...regularExams.filter((ex) => !ex.chapterName),
      ...unclassifiedExams,
    ];

    return {
      totalRegularExams: regularExams.length + unclassifiedExams.length,
      chapters,
      generalUnassignedExams,
    };
  }, [fullChapters, gradeExams, isExamDone, isSpecialExamGrade, normalizedQuery, roundSort]);

  const periodicTreeData = useMemo(() => {
    if (isSpecialExamGrade) {
      return { totalPeriodicExams: 0, terms: [] };
    }
    const periodicExams = gradeExams.filter((ex) => ex.contentCategory === 'periodic');
    const terms = PERIODIC_TREE_NODES.map((node) => {
      const termExams = periodicExams.filter((ex) => ex.periodicTerm === node.term);
      const rounds = groupExamsIntoSequentialRounds(
        termExams,
        roundSort,
        isExamDone,
        false
      );
      return {
        ...node,
        examCount: termExams.length,
        exams: termExams,
        rounds,
        doneCount: termExams.filter((it) => isExamDone(it)).length,
      };
    });

    return {
      totalPeriodicExams: periodicExams.length,
      terms,
    };
  }, [gradeExams, isExamDone, isSpecialExamGrade, roundSort]);

  // Build upload rounds list for TS10 and TNTHPTQG
  const specialGradeRounds = useMemo(() => {
    if (!isSpecialExamGrade) return [];
    return groupExamsIntoSequentialRounds(gradeExams, roundSort, isExamDone, true);
  }, [gradeExams, isExamDone, isSpecialExamGrade, roundSort]);

  const activeGradeDoneCount = useMemo(
    () => gradeExams.filter((ex) => isExamDone(ex)).length,
    [gradeExams, isExamDone]
  );

  const renderExamCard = (exam: StudentExamItem) => {
    const done = isExamDone(exam);
    const inProg = !done && exam.attemptStatus === 'in_progress';

    return (
      <article
        key={exam.id}
        className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 sm:p-4 transition-all ${
          done
            ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400'
            : 'border-slate-200 bg-white hover:border-teal-500 hover:shadow-xs'
        }`}
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {done ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                Đã làm
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-extrabold text-amber-950">
                <CircleDashed className="w-3.5 h-3.5 text-amber-700" />
                {inProg ? 'Đang làm dở' : 'Chưa làm'}
              </span>
            )}

            <span className="text-xs font-medium text-slate-500">
              Ngày tải: {formatDateVi(exam.uploadedAt)}
            </span>
          </div>

          <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
            {exam.title}
          </p>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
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
          className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors ${
            done
              ? 'border border-emerald-600 bg-white text-emerald-800 hover:bg-emerald-50'
              : 'bg-teal-600 text-white hover:bg-teal-700'
          }`}
        >
          {done ? 'Xem lại / Làm lại đề' : 'Vào làm bài'}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </article>
    );
  };

  /**
   * Renders exams inside a KTTX lesson or Periodic term:
   * - If uploaded multiple times (rounds.length > 1), groups into expandable Lần 1, Lần 2, Lần 3...
   * - If uploaded once (rounds.length === 1), renders the exam cards directly without extra nesting.
   */
  const renderLeafExamsWithOptionalRounds = (
    rounds: ExamUploadRoundGroup[],
    alwaysShowRounds = false
  ) => {
    if (rounds.length === 0) return null;

    if (!alwaysShowRounds && rounds.length === 1) {
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          {rounds[0].items.map((exam) => renderExamCard(exam))}
        </div>
      );
    }

    return (
      <div className="space-y-2.5 pt-2">
        {rounds.map((round) => (
          <details
            key={`round-${round.roundNumber}`}
            open
            className="group/round rounded-xl border border-teal-200/90 bg-teal-50/35 overflow-hidden"
          >
            <summary className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 cursor-pointer hover:bg-teal-100/40 transition-colors">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <ChevronRight
                  className="w-4 h-4 text-teal-700 shrink-0 transition-transform duration-200 group-open/round:rotate-90"
                  aria-hidden="true"
                />
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-2.5 py-0.5 text-xs font-extrabold text-white">
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  Lần {round.roundNumber}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                  <CalendarDays className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  Ngày gửi: {formatDateVi(round.uploadedAt)}
                </span>
              </div>

              <span className="text-xs font-bold text-teal-900 shrink-0">
                {round.doneCount}/{round.items.length} đề đã làm
              </span>
            </summary>

            <div className="px-3.5 pb-3.5 pt-1 grid grid-cols-1 md:grid-cols-2 gap-3">
              {round.items.map((exam) => renderExamCard(exam))}
            </div>
          </details>
        ))}
      </div>
    );
  };

  const forceSearchOpen = Boolean(normalizedQuery);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero banner */}
      <section className="bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 text-white py-6 sm:py-8 px-4">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-teal-100 mb-2">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Hệ thống Ngân hàng đề &amp; Ôn tập Toán trực tuyến</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight">
              Cây Bài Tập &amp; Đề Kiểm Tra Theo Khối Lớp
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-teal-100">
              Chọn khối lớp để mở cây <strong>Kiểm tra thường xuyên</strong> (theo từng Chương &amp; Bài học) và{' '}
              <strong>Kiểm tra định kỳ</strong> (1. GKI, 2. CKI, 3. GKII, 4. CKII), hoặc xem các lần gửi đề{' '}
              <strong>TS10</strong> &amp; <strong>TNTHPTQG</strong>.
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl w-full px-3 sm:px-6 lg:px-8 py-5 sm:py-7 flex-1 space-y-5">
        {/* Bài làm gần đây của học sinh đang đăng nhập */}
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

        {/* BƯỚC 1: CHỌN KHỐI LỚP & CÔNG CỤ TÌM NHANH / SẮP XẾP LẦN GỬI ĐỀ */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Chọn khối / lớp của em
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Chọn Toán 6 → Toán 12 để xem cây bài tập theo Chương/Bài và 4 kỳ kiểm tra, hoặc chọn TS10 / TNTHPTQG để xem theo từng lần gửi đề.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 min-[440px]:grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
            {ALL_GRADE_CODES.map((g) => {
              const count = filterTree[g]?.totalCount || 0;
              const isSelected = grade === g;
              const subtitle = GRADE_SUBTITLES[g];
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectGrade(g)}
                  className={`min-h-[58px] flex flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-center transition-all cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-600 text-white shadow-xs ring-2 ring-teal-600/30'
                      : count > 0
                      ? 'border-slate-300 bg-white text-slate-900 hover:border-teal-500 hover:bg-teal-50/40'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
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
                    {count > 0 ? `${count} đề` : '0 đề'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Thanh sắp xếp Lần tải lên (Mới nhất / Cũ nhất) & Tìm nhanh */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-slate-700">
                Thứ tự lần gửi đề:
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
                placeholder="Tìm nhanh tên đề, chương, bài..."
                aria-label="Tìm nhanh tên đề, chương, bài"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>
        </search>

        {/* BƯỚC 2: CÂY BÀI TẬP & ĐỀ KIỂM TRA CỦA KHỐI ĐANG CHỌN */}
        <section
          aria-labelledby="exam-tree-heading"
          className="exam-tree rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
        >
          {/* Thanh tiêu đề của Cây khối lớp đang mở */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white px-4 sm:px-6 py-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <FolderTree className="w-5 h-5 text-teal-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h2 id="exam-tree-heading" className="text-base sm:text-lg font-bold leading-snug">
                  {GRADE_SUBTITLES[grade]
                    ? `${formatGradeLabel(grade)} — ${GRADE_SUBTITLES[grade]}`
                    : `Cây Bài Tập & Đề Kiểm Tra — ${formatGradeLabel(grade)}`}
                </h2>
                <p className="text-xs text-slate-300">
                  {isSpecialExamGrade
                    ? 'Hiển thị các đề theo từng lần giáo viên gửi đề lên (Lần 1, Lần 2, Lần 3…)'
                    : 'Bấm vào từng mục trong cây để mở Chương → Bài học hoặc chọn 1 trong 4 kỳ kiểm tra định kỳ'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isSpecialExamGrade ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTreeExpandMode('with_exams');
                      setTreeResetSeed((s) => s + 1);
                    }}
                    className="rounded-lg border border-teal-400/50 bg-teal-500/20 px-2.5 py-1 text-xs font-bold text-teal-100 hover:bg-teal-500/35 cursor-pointer"
                  >
                    Mở mục đã có đề
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTreeExpandMode('collapsed');
                      setTreeResetSeed((s) => s + 1);
                    }}
                    className="rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    Thu gọn cây
                  </button>
                </div>
              ) : null}

              <span className="rounded-xl bg-slate-800 border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-200">
                Đã làm: <strong className="text-teal-300">{activeGradeDoneCount}</strong> /{' '}
                {gradeExams.length} đề
              </span>
            </div>
          </div>

          {loading ? (
            <div role="status" className="p-12 text-center text-slate-500">
              Đang tải cây bài tập và đề kiểm tra...
            </div>
          ) : isSpecialExamGrade ? (
            /* ===============================================================
               GIAO DIỆN TS10 & TNTHPTQG: HIỂN THỊ CÁC LẦN GỬI ĐỀ LÊN (LẦN 1, LẦN 2...)
               =============================================================== */
            <div className="p-3.5 sm:p-6 space-y-4">
              {specialGradeRounds.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 sm:p-10 text-center space-y-2">
                  <GraduationCap
                    className="w-10 h-10 text-slate-400 mx-auto"
                    aria-hidden="true"
                  />
                  <p className="text-base font-bold text-slate-800">
                    Hiện chưa có lần gửi đề nào cho {formatGradeLabel(grade)}
                  </p>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    Khi giáo viên tải đề lên cho {formatGradeLabel(grade)}, các đợt đề sẽ tự động xuất hiện tại đây theo thứ tự <strong>Lần 1, Lần 2, Lần 3…</strong>
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {specialGradeRounds.map((round) => (
                    <details
                      key={`${grade}-round-${round.roundNumber}`}
                      open
                      className="group/tsround rounded-2xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                    >
                      <summary className="flex flex-wrap items-center justify-between gap-2.5 bg-white px-4 py-3.5 cursor-pointer hover:bg-teal-50/40 transition-colors border-b border-slate-100">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <ChevronRight
                            className="w-4 h-4 text-teal-700 shrink-0 transition-transform duration-200 group-open/tsround:rotate-90"
                            aria-hidden="true"
                          />
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1 text-xs sm:text-sm font-extrabold text-white shadow-2xs">
                            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                            Lần {round.roundNumber}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-slate-600">
                            <CalendarDays
                              className="w-4 h-4 text-teal-700"
                              aria-hidden="true"
                            />
                            Ngày gửi đề: {formatDateVi(round.uploadedAt)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                            {round.items.length} đề
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            ({round.doneCount}/{round.items.length} đã làm)
                          </span>
                        </div>
                      </summary>

                      <div className="p-3.5 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {round.items.map((exam) => renderExamCard(exam))}
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ===============================================================
               GIAO DIỆN CÂY TOÁN 6 -> TOÁN 12:
               NHÁNH 1: KIỂM TRA THƯỜNG XUYÊN (CHƯƠNG -> BÀI -> ĐÃ CÓ ĐỀ / CHƯA CÓ ĐỀ -> LẦN 1, LẦN 2...)
               NHÁNH 2: KIỂM TRA ĐỊNH KỲ (1. GKI, 2. CKI, 3. GKII, 4. CKII)
               =============================================================== */
            <div key={`${grade}-${treeResetSeed}`} className="p-3 sm:p-6 space-y-4">
              {/* NHÁNH 1: KIỂM TRA THƯỜNG XUYÊN */}
              <details
                open={
                  forceSearchOpen
                    ? regularTreeData.totalRegularExams > 0 ||
                      regularTreeData.chapters.length > 0
                    : treeExpandMode === 'with_exams'
                    ? regularTreeData.totalRegularExams > 0
                    : false
                }
                className="group/kttx rounded-2xl border border-teal-200 bg-teal-50/20 overflow-hidden"
              >
                <summary className="flex flex-wrap items-center justify-between gap-2 bg-teal-50/70 px-3.5 sm:px-5 py-3.5 cursor-pointer hover:bg-teal-100/60 transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ChevronRight
                      className="w-5 h-5 text-teal-800 shrink-0 transition-transform duration-200 group-open/kttx:rotate-90"
                      aria-hidden="true"
                    />
                    <FolderKanban
                      className="w-5 h-5 text-teal-700 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-sm sm:text-base font-extrabold text-teal-950">
                      Phần 1. Kiểm tra thường xuyên
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-slate-600">
                      {regularTreeData.chapters.length} chương
                    </span>
                    {regularTreeData.totalRegularExams > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                        <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                        Đã có {regularTreeData.totalRegularExams} đề
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                        Chưa có đề
                      </span>
                    )}
                  </div>
                </summary>

                <div className="px-3 sm:px-5 py-3.5 space-y-2.5 border-t border-teal-100">
                  {regularTreeData.chapters.length === 0 ? (
                    <p className="text-sm text-slate-500 py-3 px-2">
                      Không tìm thấy chương/bài phù hợp với từ khóa tìm kiếm.
                    </p>
                  ) : (
                    <div className="pl-2.5 sm:pl-4 border-l-2 border-teal-200 space-y-2.5">
                      {regularTreeData.chapters.map((chap) => {
                        const chapHasExams = chap.examCount > 0;
                        const defaultChapOpen = forceSearchOpen
                          ? chapHasExams
                          : treeExpandMode === 'with_exams'
                          ? chapHasExams
                          : false;

                        return (
                          <details
                            key={chap.chapterName}
                            open={defaultChapOpen}
                            className={`group/chap rounded-xl border transition-colors overflow-hidden ${
                              chapHasExams
                                ? 'border-teal-200 bg-white'
                                : 'border-slate-200 bg-slate-50/60'
                            }`}
                          >
                            <summary className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors">
                              <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                                <ChevronRight
                                  className="w-4 h-4 mt-0.5 sm:mt-0 text-slate-600 shrink-0 transition-transform duration-200 group-open/chap:rotate-90"
                                  aria-hidden="true"
                                />
                                <Folder
                                  className={`w-4 h-4 mt-0.5 sm:mt-0 shrink-0 ${
                                    chapHasExams ? 'text-teal-600' : 'text-slate-400'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span
                                  className={`text-sm sm:text-base font-bold leading-snug ${
                                    chapHasExams ? 'text-slate-900' : 'text-slate-700'
                                  }`}
                                >
                                  {chap.chapterName}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                                {chapHasExams ? (
                                  <>
                                    <span className="text-[11px] font-semibold text-teal-700">
                                      {chap.lessonsWithExamsCount}/{chap.totalLessonsCount} bài có đề
                                    </span>
                                    <span className="inline-flex items-center rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                                      Đã có {chap.examCount} đề
                                    </span>
                                  </>
                                ) : (
                                  <span className="inline-flex items-center rounded-full bg-slate-200/75 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                                    {chap.totalLessonsCount} bài • Chưa có đề
                                  </span>
                                )}
                              </div>
                            </summary>

                            {/* Danh sách Bài học trong Chương: Báo rõ bài nào Đã có đề / Chưa có đề */}
                            <div className="px-3 sm:px-4 pb-3.5 pt-1 border-t border-slate-100">
                              <div className="pl-2.5 sm:pl-4 border-l-2 border-slate-200 space-y-2 pt-2">
                                {chap.lessons.map((les) => {
                                  const hasLessonExams =
                                    les.examCount > 0 && les.exams.length > 0;

                                  if (!hasLessonExams) {
                                    return (
                                      <div
                                        key={les.lessonName}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3 py-2.5"
                                      >
                                        <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                                          <BookOpen
                                            className="w-4 h-4 mt-0.5 sm:mt-0 text-slate-400 shrink-0"
                                            aria-hidden="true"
                                          />
                                          <span className="text-xs sm:text-sm font-medium text-slate-600 leading-snug">
                                            {les.lessonName}
                                          </span>
                                        </div>

                                        <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] sm:text-xs font-bold text-slate-600 shrink-0">
                                          Chưa có đề
                                        </span>
                                      </div>
                                    );
                                  }

                                  const allLessonDone =
                                    les.doneCount > 0 &&
                                    les.doneCount === les.exams.length;

                                  return (
                                    <details
                                      key={les.lessonName}
                                      open={
                                        forceSearchOpen ||
                                        treeExpandMode === 'with_exams'
                                      }
                                      className="group/lesson rounded-xl border border-emerald-200 bg-emerald-50/20 overflow-hidden"
                                    >
                                      <summary className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 cursor-pointer hover:bg-emerald-50/60 transition-colors">
                                        <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                                          <ChevronRight
                                            className="w-4 h-4 mt-0.5 sm:mt-0 text-emerald-700 shrink-0 transition-transform duration-200 group-open/lesson:rotate-90"
                                            aria-hidden="true"
                                          />
                                          <BookOpen
                                            className="w-4 h-4 mt-0.5 sm:mt-0 text-emerald-700 shrink-0"
                                            aria-hidden="true"
                                          />
                                          <span className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                                            {les.lessonName}
                                          </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                                          {les.rounds.length > 1 ? (
                                            <span className="rounded-full bg-teal-100 border border-teal-300 px-2 py-0.5 text-[11px] font-extrabold text-teal-900">
                                              {les.rounds.length} lần gửi đề
                                            </span>
                                          ) : null}
                                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] sm:text-xs font-extrabold text-emerald-900">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                            Đã có {les.examCount} đề
                                          </span>
                                          {allLessonDone ? (
                                            <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                              Đã làm xong
                                            </span>
                                          ) : null}
                                        </div>
                                      </summary>

                                      <div className="px-3 pb-3 border-t border-emerald-100 bg-white/80">
                                        {renderLeafExamsWithOptionalRounds(
                                          les.rounds,
                                          false
                                        )}
                                      </div>
                                    </details>
                                  );
                                })}

                                {/* Đề ôn tập chung cả chương (nếu giáo viên tải đề gắn Chương mà không chọn Bài cụ thể) */}
                                {chap.directExams.length > 0 ? (
                                  <details
                                    open={
                                      forceSearchOpen ||
                                      treeExpandMode === 'with_exams'
                                    }
                                    className="group/chapdirect rounded-xl border border-emerald-200 bg-emerald-50/20 overflow-hidden"
                                  >
                                    <summary className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 cursor-pointer hover:bg-emerald-50/60 transition-colors">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <ChevronRight
                                          className="w-4 h-4 text-emerald-700 shrink-0 transition-transform duration-200 group-open/chapdirect:rotate-90"
                                          aria-hidden="true"
                                        />
                                        <FileSpreadsheet
                                          className="w-4 h-4 text-emerald-700 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span className="text-xs sm:text-sm font-bold text-slate-900">
                                          Đề kiểm tra / ôn tập chung cả chương
                                        </span>
                                      </div>
                                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                                        Đã có {chap.directExams.length} đề
                                      </span>
                                    </summary>

                                    <div className="px-3 pb-3 border-t border-emerald-100 bg-white/80">
                                      {renderLeafExamsWithOptionalRounds(
                                        chap.directRounds,
                                        false
                                      )}
                                    </div>
                                  </details>
                                ) : null}
                              </div>
                            </div>
                          </details>
                        );
                      })}

                      {/* Đề KTTX chưa gắn chương cụ thể (nếu có) */}
                      {regularTreeData.generalUnassignedExams.length > 0 ? (
                        <details
                          open={forceSearchOpen || treeExpandMode === 'with_exams'}
                          className="group/unassigned rounded-xl border border-teal-200 bg-white overflow-hidden"
                        >
                          <summary className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 cursor-pointer hover:bg-slate-50">
                            <div className="flex items-center gap-2">
                              <ChevronRight
                                className="w-4 h-4 text-teal-700 shrink-0 transition-transform duration-200 group-open/unassigned:rotate-90"
                                aria-hidden="true"
                              />
                              <Folder
                                className="w-4 h-4 text-teal-600 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-sm font-bold text-slate-900">
                                Đề ôn tập tổng hợp khác
                              </span>
                            </div>
                            <span className="inline-flex items-center rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                              Đã có {regularTreeData.generalUnassignedExams.length} đề
                            </span>
                          </summary>
                          <div className="px-3.5 pb-3.5 border-t border-slate-100">
                            {renderLeafExamsWithOptionalRounds(
                              groupExamsIntoSequentialRounds(
                                regularTreeData.generalUnassignedExams,
                                roundSort,
                                isExamDone,
                                false
                              ),
                              false
                            )}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  )}
                </div>
              </details>

              {/* NHÁNH 2: KIỂM TRA ĐỊNH KỲ (1. GKI, 2. CKI, 3. GKII, 4. CKII) */}
              <details
                open={
                  forceSearchOpen
                    ? periodicTreeData.totalPeriodicExams > 0
                    : treeExpandMode === 'with_exams'
                    ? periodicTreeData.totalPeriodicExams > 0
                    : false
                }
                className="group/ktdk rounded-2xl border border-indigo-200 bg-indigo-50/20 overflow-hidden"
              >
                <summary className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50/70 px-3.5 sm:px-5 py-3.5 cursor-pointer hover:bg-indigo-100/60 transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ChevronRight
                      className="w-5 h-5 text-indigo-900 shrink-0 transition-transform duration-200 group-open/ktdk:rotate-90"
                      aria-hidden="true"
                    />
                    <FolderKanban
                      className="w-5 h-5 text-indigo-700 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-sm sm:text-base font-extrabold text-indigo-950">
                      Phần 2. Kiểm tra định kỳ
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-slate-600">
                      4 kỳ thi (GKI, CKI, GKII, CKII)
                    </span>
                    {periodicTreeData.totalPeriodicExams > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                        <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                        Đã có {periodicTreeData.totalPeriodicExams} đề
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                        Chưa có đề
                      </span>
                    )}
                  </div>
                </summary>

                <div className="px-3 sm:px-5 py-3.5 border-t border-indigo-100">
                  <div className="pl-2.5 sm:pl-4 border-l-2 border-indigo-200 space-y-2.5">
                    {periodicTreeData.terms.map((termNode) => {
                      const hasTermExams = termNode.examCount > 0;

                      if (!hasTermExams) {
                        return (
                          <div
                            key={termNode.term}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3.5 py-3"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Folder
                                className="w-4 h-4 text-slate-400 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-sm sm:text-base font-bold text-slate-700">
                                {termNode.codeLabel}
                              </span>
                              <span className="text-xs sm:text-sm text-slate-500">
                                — {termNode.fullName}
                              </span>
                            </div>

                            <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-bold text-slate-600 shrink-0">
                              Chưa có đề
                            </span>
                          </div>
                        );
                      }

                      return (
                        <details
                          key={termNode.term}
                          open={
                            forceSearchOpen || treeExpandMode === 'with_exams'
                          }
                          className="group/term rounded-xl border border-indigo-200 bg-white overflow-hidden"
                        >
                          <summary className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 cursor-pointer hover:bg-indigo-50/40 transition-colors">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <ChevronRight
                                className="w-4 h-4 text-indigo-700 shrink-0 transition-transform duration-200 group-open/term:rotate-90"
                                aria-hidden="true"
                              />
                              <Folder
                                className="w-4 h-4 text-indigo-600 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-sm sm:text-base font-extrabold text-slate-900">
                                {termNode.codeLabel}
                              </span>
                              <span className="text-xs sm:text-sm font-medium text-slate-600">
                                — {termNode.fullName}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {termNode.rounds.length > 1 ? (
                                <span className="rounded-full bg-teal-100 border border-teal-300 px-2 py-0.5 text-[11px] font-extrabold text-teal-900">
                                  {termNode.rounds.length} lần gửi đề
                                </span>
                              ) : null}
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                Đã có {termNode.examCount} đề
                              </span>
                            </div>
                          </summary>

                          <div className="px-3.5 pb-3.5 border-t border-slate-100 bg-slate-50/40">
                            {renderLeafExamsWithOptionalRounds(
                              termNode.rounds,
                              false
                            )}
                          </div>
                        </details>
                      );
                    })}
                  </div>
                </div>
              </details>
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
