'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  LayoutGrid,
  Send,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RichBlocks } from '@/components/RichBlocks';
import type { ChoiceItem, ContentBlock, SubStatementItem } from '@/lib/types';

interface QuestionPayload {
  id: string;
  sectionId: string;
  groupId: string | null;
  questionNumber: number;
  sectionQuestionNumber: number;
  questionLabel: string;
  questionType: string;
  points: number;
  isRequired: boolean;
  stemBlocks: ContentBlock[];
  choices: ChoiceItem[];
  statements: SubStatementItem[];
  answerHint: string | null;
  savedAnswer: {
    selectedChoice?: string | null;
    trueFalseAnswers?: Record<string, boolean | null>;
    shortAnswerRaw?: string;
    essayText?: string;
    isCorrect?: boolean | null;
    earnedPoints?: number;
    teacherComment?: string;
  } | null;
  answerKey?: {
    correctChoice?: string | null;
    trueFalseKeys?: Record<string, boolean> | null;
    acceptedShortAnswers?: string[] | null;
    rubricBlocks?: ContentBlock[];
  } | null;
}

interface AnswerDraft {
  selectedChoice?: string | null;
  trueFalseAnswers?: Record<string, boolean | null>;
  shortAnswerRaw?: string;
  essayText?: string;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export default function ExamTakingPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = params?.attemptId || '';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [attempt, setAttempt] = useState<{
    id: string;
    examId: string;
    examCode: string;
    examTitle: string;
    grade: string;
    semester: string;
    versionNumber: number;
    attemptNumber: number;
    studentCode: string;
    studentName: string;
    className: string;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    expiresAt: string;
    durationMinutes: number;
    canViewResultsAndKeys: boolean;
  } | null>(null);

  const [resultSummary, setResultSummary] = useState<{
    objectiveScore: number;
    essayScore: number;
    totalScore: number;
    maxScore: number;
    gradingStatus: string;
    completedSeconds: number;
  } | null>(null);

  const [sections, setSections] = useState<
    Array<{
      id: string;
      partLabel: string;
      title: string;
      instructions: string;
      sharedStemBlocks: ContentBlock[];
      scoringRule: string;
    }>
  >([]);

  const [groups, setGroups] = useState<
    Array<{
      id: string;
      sectionId: string;
      title: string;
      promptBlocks: ContentBlock[];
    }>
  >([]);

  const [questions, setQuestions] = useState<QuestionPayload[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [justSubmittedBanner, setJustSubmittedBanner] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const dirtyRef = useRef(false);
  const answersRef = useRef<Record<string, AnswerDraft>>({});
  answersRef.current = answers;

  const localDraftKey = `nhd_draft_v1_${attemptId}`;

  const fetchAttemptData = useCallback(async () => {
    if (!attemptId) return;
    setLoading(true);
    try {
      const resp = await fetch(`/api/student/attempts/${attemptId}`);
      const data = await resp.json();
      if (!resp.ok) {
        setLoadError(data.error || 'Không thể mở bài làm này.');
        return;
      }

      setAttempt(data.attempt);
      setResultSummary(data.resultSummary || null);
      setSections(data.sections || []);
      setGroups(data.groups || []);
      setQuestions(data.questions || []);

      // Hydrate answers from server + merge any newer offline localStorage backup
      const initial: Record<string, AnswerDraft> = {};
      for (const q of (data.questions || []) as QuestionPayload[]) {
        if (q.savedAnswer) {
          initial[q.id] = {
            selectedChoice: q.savedAnswer.selectedChoice ?? null,
            trueFalseAnswers: q.savedAnswer.trueFalseAnswers ?? {},
            shortAnswerRaw: q.savedAnswer.shortAnswerRaw ?? '',
            essayText: q.savedAnswer.essayText ?? '',
          };
        }
      }

      if (data.attempt.status === 'in_progress') {
        try {
          const rawLocal = localStorage.getItem(localDraftKey);
          if (rawLocal) {
            const parsedLocal = JSON.parse(rawLocal) as Record<string, AnswerDraft>;
            Object.assign(initial, parsedLocal);
            dirtyRef.current = true;
          }
        } catch {
          // ignore localStorage read errors
        }
      } else if (data.attempt?.examId) {
        try {
          const rawDone = localStorage.getItem('nhd_done_exams_v1');
          const doneList: string[] = rawDone ? JSON.parse(rawDone) : [];
          if (!doneList.includes(data.attempt.examId)) {
            doneList.push(data.attempt.examId);
            localStorage.setItem('nhd_done_exams_v1', JSON.stringify(doneList));
          }
        } catch {
          // ignore localStorage write errors
        }
      }

      setAnswers(initial);
    } catch {
      setLoadError('Mất kết nối tới máy chủ. Vui lòng tải lại trang.');
    } finally {
      setLoading(false);
    }
  }, [attemptId, localDraftKey]);

  useEffect(() => {
    fetchAttemptData();
  }, [fetchAttemptData]);

  // Persist locally & auto-save to server every 6 seconds when dirty
  const syncAnswersToServer = useCallback(async () => {
    if (!attempt || attempt.status !== 'in_progress' || !dirtyRef.current) return;
    setSaveState('saving');
    try {
      const resp = await fetch(`/api/student/attempts/${attemptId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: answersRef.current }),
      });
      if (resp.ok) {
        dirtyRef.current = false;
        setSaveState('saved');
      } else {
        setSaveState('offline');
      }
    } catch {
      setSaveState('offline');
    }
  }, [attempt, attemptId]);

  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return;
    const timer = setInterval(() => {
      syncAnswersToServer();
    }, 6000);
    const onOnline = () => {
      dirtyRef.current = true;
      syncAnswersToServer();
    };
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [attempt, syncAnswersToServer]);

  const updateAnswer = (qId: string, updater: (prev: AnswerDraft) => AnswerDraft) => {
    if (!attempt || attempt.status !== 'in_progress') return;
    setAnswers((prev) => {
      const next = {
        ...prev,
        [qId]: updater(prev[qId] || {}),
      };
      try {
        localStorage.setItem(localDraftKey, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      dirtyRef.current = true;
      return next;
    });
  };

  const executeSubmit = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    if (confirmDialogRef.current?.open) {
      confirmDialogRef.current.close();
    }
    try {
      const resp = await fetch(`/api/student/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: answersRef.current }),
      });
      if (resp.ok) {
        try {
          localStorage.removeItem(localDraftKey);
        } catch {
          // ignore
        }
        dirtyRef.current = false;
        setJustSubmittedBanner(true);
        await fetchAttemptData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, fetchAttemptData, localDraftKey, submitting]);

  // Countdown clock when in_progress
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') {
      setRemainingSec(null);
      return;
    }
    const expMs = new Date(attempt.expiresAt).getTime();
    const tick = () => {
      const left = Math.max(0, Math.round((expMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        executeSubmit();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [attempt, executeSubmit]);

  const isQuestionAnswered = useCallback(
    (q: QuestionPayload): 'complete' | 'partial' | 'empty' => {
      const ans = answers[q.id];
      if (!ans) return 'empty';
      if (q.questionType === 'multiple_choice') {
        return ans.selectedChoice ? 'complete' : 'empty';
      }
      if (q.questionType === 'true_false') {
        const tf = ans.trueFalseAnswers || {};
        const totalSt = q.statements.length || 4;
        const filled = q.statements.filter((st) => typeof tf[st.label] === 'boolean').length;
        if (filled === 0) return 'empty';
        return filled >= totalSt ? 'complete' : 'partial';
      }
      if (q.questionType === 'short_answer') {
        return (ans.shortAnswerRaw || '').trim() ? 'complete' : 'empty';
      }
      return (ans.essayText || '').trim() ? 'complete' : 'empty';
    },
    [answers]
  );

  const progressStats = useMemo(() => {
    let complete = 0;
    let partial = 0;
    for (const q of questions) {
      const st = isQuestionAnswered(q);
      if (st === 'complete') complete++;
      else if (st === 'partial') partial++;
    }
    return {
      complete,
      partial,
      unanswered: questions.length - complete - partial,
      total: questions.length,
    };
  }, [questions, isQuestionAnswered]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-600">
        Đang tải đề thi và công thức Toán...
      </div>
    );
  }

  if (loadError || !attempt) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center space-y-4">
        <XCircle className="w-12 h-12 text-red-600" />
        <p className="text-base font-bold text-slate-900">{loadError}</p>
        <Link
          href="/"
          className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Về trang danh sách đề
        </Link>
      </div>
    );
  }

  const isSubmitted = attempt.status !== 'in_progress';
  const groupById = new Map(groups.map((g) => [g.id, g]));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Sticky Exam Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs shadow-2xs">
        <div className="mx-auto max-w-6xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-teal-700"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Trang chủ
              </Link>
              <span className="text-slate-300">•</span>
              <span className="text-xs font-semibold text-teal-800">
                {attempt.studentName} ({attempt.className} — {attempt.studentCode})
              </span>
            </div>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {attempt.examTitle} <span className="text-xs font-normal text-slate-500">(v{attempt.versionNumber})</span>
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {!isSubmitted ? (
              <>
                <span
                  role="status"
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500"
                >
                  {saveState === 'offline' ? (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                      Đã lưu tạm trên máy (chờ mạng)
                    </>
                  ) : saveState === 'saving' ? (
                    <>
                      <CloudUpload className="w-3.5 h-3.5 text-teal-600" />
                      Đang lưu tạm...
                    </>
                  ) : saveState === 'saved' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-600" />
                      Đã lưu tạm tự động
                    </>
                  ) : null}
                </span>

                {remainingSec !== null ? (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-mono font-bold border ${
                      remainingSec < 300
                        ? 'bg-red-50 text-red-700 border-red-300'
                        : 'bg-slate-100 text-slate-900 border-slate-200'
                    }`}
                  >
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    {formatSeconds(remainingSec)}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => confirmDialogRef.current?.showModal()}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer shadow-xs"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  Nộp bài
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 border border-teal-200 px-3 py-1.5 text-xs font-bold text-teal-800">
                <CheckCircle2 className="w-4 h-4" />
                Đã nộp bài
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl w-full px-3.5 sm:px-5 py-5 pb-28 lg:pb-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left/Main column: Result Banner (if submitted) + Exam Sections & Questions */}
        <div className="lg:col-span-9 space-y-6">
          {isSubmitted ? (
            <section className="rounded-2xl border-2 border-teal-500 bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-900">
                    <CheckCircle2 className="w-4 h-4" />
                    {justSubmittedBanner ? 'Nộp bài thành công!' : 'Bài làm đã được ghi nhận'}
                  </span>
                  <h2 className="mt-2 text-xl font-bold text-slate-900">
                    Kết quả bài làm của {attempt.studentName} ({attempt.className})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mã đề: {attempt.examCode} • Phiên bản đề v{attempt.versionNumber} • Lần làm thứ{' '}
                    {attempt.attemptNumber}
                  </p>
                </div>

                {attempt.canViewResultsAndKeys && resultSummary ? (
                  <div className="rounded-2xl bg-teal-600 text-white px-6 py-4 text-center">
                    <div className="text-xs uppercase tracking-wider text-teal-100 font-semibold">
                      Điểm đạt được
                    </div>
                    <div className="text-3xl font-extrabold mt-0.5">
                      {resultSummary.totalScore}{' '}
                      <span className="text-base font-medium text-teal-100">
                        / {resultSummary.maxScore}
                      </span>
                    </div>
                    {resultSummary.maxScore !== 10 && resultSummary.maxScore > 0 ? (
                      <div className="text-xs text-teal-100 mt-0.5">
                        (Quy đổi thang 10:{' '}
                        <strong>
                          {((resultSummary.totalScore / resultSummary.maxScore) * 10).toFixed(2)}
                        </strong>{' '}
                        đ)
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
                    Bài làm đã được lưu an toàn. Điểm và đáp án sẽ hiển thị sau khi giáo viên mở công bố điểm.
                  </div>
                )}
              </div>

              {/* BẢNG ĐÁP ÁN TỔNG HỢP CẢ 3 PHẦN SAU KHI NỘP BÀI */}
              {attempt.canViewResultsAndKeys ? (() => {
                const mcqQs = questions.filter((q) => q.questionType === 'multiple_choice');
                const tfQs = questions.filter((q) => q.questionType === 'true_false');
                const saQs = questions.filter((q) => q.questionType === 'short_answer');
                return (
                  <div className="border-t border-slate-200 pt-4 space-y-4">
                    <h3 className="text-sm font-extrabold uppercase tracking-wide text-teal-900">
                      Bảng đáp án chính thức &amp; Đối chiếu bài làm
                    </h3>

                    {mcqQs.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-slate-700">
                          Phần I. Trắc nghiệm nhiều phương án lựa chọn
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="min-w-full text-xs text-center border-collapse">
                            <thead className="bg-slate-100 text-slate-700 font-bold">
                              <tr>
                                <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left whitespace-nowrap">
                                  Câu
                                </th>
                                {mcqQs.map((mq) => (
                                  <th
                                    key={mq.id}
                                    className="border-b border-r last:border-r-0 border-slate-200 px-2.5 py-2 whitespace-nowrap"
                                  >
                                    {mq.questionLabel.replace(/^Câu\s*/i, '')}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="bg-emerald-50/60 font-bold text-emerald-900">
                                <td className="border-b border-r border-slate-200 px-2.5 py-2 text-left whitespace-nowrap">
                                  Đáp án
                                </td>
                                {mcqQs.map((mq) => (
                                  <td
                                    key={mq.id}
                                    className="border-b border-r last:border-r-0 border-slate-200 px-2.5 py-2"
                                  >
                                    {mq.answerKey?.correctChoice || '—'}
                                  </td>
                                ))}
                              </tr>
                              <tr>
                                <td className="border-r border-slate-200 px-2.5 py-2 text-left font-semibold text-slate-700 whitespace-nowrap">
                                  Em chọn
                                </td>
                                {mcqQs.map((mq) => {
                                  const picked = mq.savedAnswer?.selectedChoice || '';
                                  const ok = picked && picked === mq.answerKey?.correctChoice;
                                  return (
                                    <td
                                      key={mq.id}
                                      className={`border-r last:border-r-0 border-slate-200 px-2.5 py-2 font-bold ${
                                        !picked
                                          ? 'text-slate-400'
                                          : ok
                                          ? 'text-emerald-700'
                                          : 'text-rose-700 bg-rose-50/70'
                                      }`}
                                    >
                                      {picked || '—'}
                                    </td>
                                  );
                                })}
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}

                    {tfQs.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-slate-700">
                          Phần II. Bảng đáp án Trắc nghiệm Đúng / Sai
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="min-w-full text-xs border-collapse">
                            <thead className="bg-slate-100 text-slate-700 font-bold">
                              <tr>
                                <th className="border-b border-r border-slate-200 px-3 py-2 text-left whitespace-nowrap">
                                  Ý
                                </th>
                                {tfQs.map((tq) => (
                                  <th
                                    key={tq.id}
                                    className="border-b border-r last:border-r-0 border-slate-200 px-3 py-2 text-center whitespace-nowrap"
                                  >
                                    {tq.questionLabel}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {(['a', 'b', 'c', 'd'] as const).map((subKey) => (
                                <tr key={subKey} className="border-b last:border-b-0 border-slate-200">
                                  <td className="border-r border-slate-200 px-3 py-2 font-bold text-teal-900 bg-slate-50 whitespace-nowrap">
                                    Ý {subKey})
                                  </td>
                                  {tfQs.map((tq) => {
                                    const corr = tq.answerKey?.trueFalseKeys?.[subKey];
                                    const stu = tq.savedAnswer?.trueFalseAnswers?.[subKey];
                                    const isMatch = typeof corr === 'boolean' && stu === corr;
                                    return (
                                      <td
                                        key={tq.id}
                                        className="border-r last:border-r-0 border-slate-200 px-3 py-2 text-center whitespace-nowrap"
                                      >
                                        <span className="font-bold text-emerald-800">
                                          {typeof corr === 'boolean' ? (corr ? 'Đúng' : 'Sai') : '—'}
                                        </span>
                                        <span
                                          className={`ml-1.5 text-[11px] font-semibold ${
                                            stu === null || stu === undefined
                                              ? 'text-slate-400'
                                              : isMatch
                                              ? 'text-emerald-700'
                                              : 'text-rose-700'
                                          }`}
                                        >
                                          (Em:{' '}
                                          {stu === true ? 'Đ' : stu === false ? 'S' : '—'})
                                        </span>
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}

                    {saQs.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-xs font-bold text-slate-700">
                          Phần III. Bảng đáp án Trả lời ngắn
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="min-w-full text-xs text-center border-collapse">
                            <thead className="bg-slate-100 text-slate-700 font-bold">
                              <tr>
                                <th className="border-b border-r border-slate-200 px-3 py-2 text-left whitespace-nowrap">
                                  Câu
                                </th>
                                {saQs.map((sq) => (
                                  <th
                                    key={sq.id}
                                    className="border-b border-r last:border-r-0 border-slate-200 px-3 py-2 whitespace-nowrap"
                                  >
                                    {sq.questionLabel}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="bg-emerald-50/60 font-bold text-emerald-900">
                                <td className="border-b border-r border-slate-200 px-3 py-2 text-left whitespace-nowrap">
                                  Đáp số chuẩn
                                </td>
                                {saQs.map((sq) => (
                                  <td
                                    key={sq.id}
                                    className="border-b border-r last:border-r-0 border-slate-200 px-3 py-2 font-mono"
                                  >
                                    {sq.answerKey?.acceptedShortAnswers?.join(' ; ') || '—'}
                                  </td>
                                ))}
                              </tr>
                              <tr>
                                <td className="border-r border-slate-200 px-3 py-2 text-left font-semibold text-slate-700 whitespace-nowrap">
                                  Đáp số của em
                                </td>
                                {saQs.map((sq) => {
                                  const raw = sq.savedAnswer?.shortAnswerRaw?.trim() || '';
                                  const ok = sq.savedAnswer?.isCorrect === true;
                                  return (
                                    <td
                                      key={sq.id}
                                      className={`border-r last:border-r-0 border-slate-200 px-3 py-2 font-mono font-bold ${
                                        !raw
                                          ? 'text-slate-400'
                                          : ok
                                          ? 'text-emerald-700'
                                          : 'text-rose-700 bg-rose-50/70'
                                      }`}
                                    >
                                      {raw || '—'}
                                    </td>
                                  );
                                })}
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })() : null}
            </section>
          ) : null}

          {sections.map((sec) => {
            const secQuestions = questions.filter((q) => q.sectionId === sec.id);
            if (secQuestions.length === 0) return null;
            const renderedGroups = new Set<string>();

            return (
              <section key={sec.id} className="space-y-4">
                <div className="rounded-2xl bg-slate-900 text-white px-5 py-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-teal-300">
                    {sec.partLabel}
                  </div>
                  <h2 className="text-base sm:text-lg font-bold mt-0.5">{sec.title}</h2>
                  {sec.instructions ? (
                    <p className="mt-1 text-xs sm:text-sm text-slate-300">{sec.instructions}</p>
                  ) : null}
                  {sec.sharedStemBlocks.length > 0 ? (
                    <div className="mt-3 rounded-xl bg-white text-slate-900 p-3">
                      <RichBlocks blocks={sec.sharedStemBlocks} />
                    </div>
                  ) : null}
                </div>

                {secQuestions.map((q) => {
                  const grp = q.groupId ? groupById.get(q.groupId) : null;
                  const showGroupBanner = Boolean(grp && !renderedGroups.has(grp.id));
                  if (grp) renderedGroups.add(grp.id);

                  const draft = answers[q.id] || {};
                  const saved = q.savedAnswer;
                  const key = q.answerKey;

                  return (
                    <React.Fragment key={q.id}>
                      {showGroupBanner && grp ? (
                        <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-5">
                          <div className="text-xs font-bold uppercase tracking-wide text-teal-800 mb-2">
                            {grp.title || 'Phần dẫn & Hình vẽ dùng chung cho nhóm câu hỏi'}
                          </div>
                          <RichBlocks blocks={grp.promptBlocks} />
                        </div>
                      ) : null}

                      <article
                        id={`question-${q.id}`}
                        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-4"
                      >
                        {/* Question header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white">
                              {q.questionLabel}
                            </span>
                            <span className="text-xs font-medium text-slate-500">
                              ({q.points} điểm)
                            </span>
                          </div>

                          {isSubmitted && attempt.canViewResultsAndKeys && saved ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                                saved.earnedPoints === q.points
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : (saved.earnedPoints || 0) > 0
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-red-50 text-red-800 border border-red-200'
                              }`}
                            >
                              Đạt: {saved.earnedPoints ?? 0} / {q.points} điểm
                            </span>
                          ) : null}
                        </div>

                        {/* Question Stem */}
                        <div className="text-base text-slate-900">
                          <RichBlocks blocks={q.stemBlocks} />
                        </div>

                        {/* TYPE 1: MULTIPLE CHOICE (A, B, C, D) */}
                        {q.questionType === 'multiple_choice' ? (
                          <fieldset>
                            <legend className="sr-only">
                              Chọn 1 phương án trả lời cho {q.questionLabel}
                            </legend>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {q.choices.map((ch) => {
                                const isSelected = draft.selectedChoice === ch.label;
                                const isCorrectChoice = key?.correctChoice === ch.label;

                                let cardStyle =
                                  'border-slate-200 bg-white hover:border-teal-400';
                                if (isSubmitted && key) {
                                  if (isCorrectChoice) {
                                    cardStyle =
                                      'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500';
                                  } else if (isSelected && !isCorrectChoice) {
                                    cardStyle = 'border-red-400 bg-red-50/70';
                                  }
                                } else if (isSelected) {
                                  cardStyle =
                                    'border-teal-600 bg-teal-50/80 ring-2 ring-teal-600';
                                }

                                return (
                                  <label
                                    key={ch.label}
                                    className={`min-h-[50px] flex items-start gap-3 rounded-xl border p-3.5 sm:p-4 text-base transition-all ${
                                      isSubmitted ? 'cursor-default' : 'cursor-pointer'
                                    } ${cardStyle}`}
                                  >
                                    <input
                                      type="radio"
                                      name={`mcq-${q.id}`}
                                      value={ch.label}
                                      checked={isSelected}
                                      disabled={isSubmitted}
                                      onChange={() =>
                                        updateAnswer(q.id, (prev) => ({
                                          ...prev,
                                          selectedChoice: ch.label,
                                        }))
                                      }
                                      className="mt-1 w-5 h-5 accent-teal-600 shrink-0"
                                    />
                                    <div className="min-w-0 flex-1 leading-relaxed">
                                      <span className="font-bold text-teal-800 mr-1.5">
                                        {ch.label}.
                                      </span>
                                      <RichBlocks
                                        blocks={ch.blocks}
                                        className="inline"
                                      />
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </fieldset>
                        ) : null}

                        {/* TYPE 2: TRUE / FALSE (a, b, c, d) — Bảng trả lời Đúng / Sai rõ ràng */}
                        {q.questionType === 'true_false' ? (
                          <div className="space-y-2.5">
                            <p className="text-xs font-semibold text-slate-600">
                              Bảng chọn <strong>Đúng</strong> hoặc <strong>Sai</strong> cho từng ý a, b, c, d:
                            </p>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                              <table className="min-w-full text-sm border-collapse">
                                <thead className="bg-slate-100 text-xs font-bold text-slate-700">
                                  <tr>
                                    <th className="border-b border-r border-slate-200 px-3 py-2 text-left">
                                      Mệnh đề / Khẳng định
                                    </th>
                                    <th className="border-b border-r border-slate-200 px-3 py-2 text-center w-20">
                                      Đúng
                                    </th>
                                    <th className="border-b border-slate-200 px-3 py-2 text-center w-20">
                                      Sai
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {q.statements.map((st) => {
                                    const currentVal = draft.trueFalseAnswers?.[st.label];
                                    const correctVal = key?.trueFalseKeys?.[st.label];

                                    return (
                                      <tr
                                        key={st.label}
                                        className="border-b last:border-b-0 border-slate-200 bg-white hover:bg-slate-50/70"
                                      >
                                        <td className="border-r border-slate-200 p-3 align-middle">
                                          <span className="font-bold text-teal-800 mr-1.5">
                                            {st.label})
                                          </span>
                                          <RichBlocks blocks={st.blocks} className="inline" />
                                          {isSubmitted && typeof correctVal === 'boolean' ? (
                                            <span className="ml-2 inline-block rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-900">
                                              Đáp án: {correctVal ? 'Đúng' : 'Sai'}
                                            </span>
                                          ) : null}
                                        </td>
                                        <td className="border-r border-slate-200 p-2 text-center align-middle">
                                          <button
                                            type="button"
                                            disabled={isSubmitted}
                                            aria-label={`Chọn Đúng cho ý ${st.label}`}
                                            onClick={() =>
                                              updateAnswer(q.id, (prev) => ({
                                                ...prev,
                                                trueFalseAnswers: {
                                                  ...(prev.trueFalseAnswers || {}),
                                                  [st.label]: true,
                                                },
                                              }))
                                            }
                                            className={`min-h-[40px] w-full rounded-xl px-3 py-2 text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                                              currentVal === true
                                                ? 'bg-teal-600 text-white border-teal-600'
                                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                            }`}
                                          >
                                            Đúng
                                          </button>
                                        </td>
                                        <td className="p-2 text-center align-middle">
                                          <button
                                            type="button"
                                            disabled={isSubmitted}
                                            aria-label={`Chọn Sai cho ý ${st.label}`}
                                            onClick={() =>
                                              updateAnswer(q.id, (prev) => ({
                                                ...prev,
                                                trueFalseAnswers: {
                                                  ...(prev.trueFalseAnswers || {}),
                                                  [st.label]: false,
                                                },
                                              }))
                                            }
                                            className={`min-h-[40px] w-full rounded-xl px-3 py-2 text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                                              currentVal === false
                                                ? 'bg-rose-600 text-white border-rose-600'
                                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                            }`}
                                          >
                                            Sai
                                          </button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : null}

                        {/* TYPE 3: SHORT ANSWER */}
                        {q.questionType === 'short_answer' ? (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                            <label
                              htmlFor={`sa-${q.id}`}
                              className="block text-sm font-semibold text-slate-800"
                            >
                              Nhập đáp số của em:
                            </label>
                            <input
                              id={`sa-${q.id}`}
                              type="text"
                              disabled={isSubmitted}
                              value={draft.shortAnswerRaw || ''}
                              onChange={(e) =>
                                updateAnswer(q.id, (prev) => ({
                                  ...prev,
                                  shortAnswerRaw: e.target.value,
                                }))
                              }
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              placeholder="VD: -63 hoặc 0,8"
                              className="w-full sm:max-w-xs rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base font-mono font-semibold text-slate-900"
                            />
                            <p className="text-xs text-slate-500">
                              💡{' '}
                              {q.answerHint ||
                                'Chỉ điền số kết quả; chấp nhận cả dấu phẩy (,) hoặc dấu chấm (.) thập phân.'}
                            </p>
                            {isSubmitted && key?.acceptedShortAnswers?.length ? (
                              <p className="text-sm font-bold text-emerald-800 pt-1">
                                Đáp số đúng: {key.acceptedShortAnswers.join(' hoặc ')}
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {/* TYPE 4: OPTIONAL ESSAY */}
                        {q.questionType === 'essay' ? (
                          <div className="space-y-2">
                            <label
                              htmlFor={`essay-${q.id}`}
                              className="block text-sm font-semibold text-slate-800"
                            >
                              Bài trình bày tự luận của em:
                            </label>
                            <textarea
                              id={`essay-${q.id}`}
                              rows={5}
                              disabled={isSubmitted}
                              value={draft.essayText || ''}
                              onChange={(e) =>
                                updateAnswer(q.id, (prev) => ({
                                  ...prev,
                                  essayText: e.target.value,
                                }))
                              }
                              placeholder="Trình bày từng bước lời giải tại đây..."
                              className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900"
                            />
                            {saved?.teacherComment ? (
                              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-950">
                                <strong>Nhận xét của giáo viên:</strong> {saved.teacherComment}
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        {/* Detailed Solution / Rubric AFTER submission if allowed */}
                        {isSubmitted &&
                        attempt.canViewResultsAndKeys &&
                        key?.rubricBlocks &&
                        key.rubricBlocks.length > 0 ? (
                          <details className="rounded-xl border border-teal-200 bg-teal-50/40 p-4">
                            <summary className="cursor-pointer text-sm font-bold text-teal-900">
                              Xem lời giải & hướng dẫn chấm chi tiết
                            </summary>
                            <div className="mt-3 pt-3 border-t border-teal-100 text-sm">
                              <RichBlocks blocks={key.rubricBlocks} />
                            </div>
                          </details>
                        ) : null}
                      </article>
                    </React.Fragment>
                  );
                })}

                {/* BẢNG PHIẾU TRẢ LỜI / BẢNG ĐÁP ÁN CUỐI PHẦN ĐÚNG/SAI */}
                {secQuestions.some((sq) => sq.questionType === 'true_false') ? (() => {
                  const tfSecQs = secQuestions.filter((sq) => sq.questionType === 'true_false');
                  return (
                    <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/40 p-4 sm:p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-teal-950">
                          Bảng đáp án của em — Phần Trắc nghiệm Đúng / Sai
                        </h3>
                        <span className="text-xs text-slate-600">
                          {isSubmitted
                            ? 'Đối chiếu lựa chọn của em với đáp án chuẩn'
                            : 'Em có thể tích nhanh Đúng (Đ) / Sai (S) ngay tại bảng này'}
                        </span>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-teal-200 bg-white">
                        <table className="min-w-full text-xs sm:text-sm border-collapse">
                          <thead className="bg-slate-100 font-bold text-slate-800">
                            <tr>
                              <th className="border-b border-r border-slate-200 px-3 py-2.5 text-left whitespace-nowrap">
                                Ý
                              </th>
                              {tfSecQs.map((tq) => (
                                <th
                                  key={tq.id}
                                  className="border-b border-r last:border-r-0 border-slate-200 px-3 py-2.5 text-center whitespace-nowrap"
                                >
                                  {tq.questionLabel}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(['a', 'b', 'c', 'd'] as const).map((subK) => (
                              <tr key={subK} className="border-b last:border-b-0 border-slate-200">
                                <td className="border-r border-slate-200 px-3 py-2.5 font-bold text-teal-900 bg-slate-50 whitespace-nowrap">
                                  Ý {subK})
                                </td>
                                {tfSecQs.map((tq) => {
                                  const cur = answers[tq.id]?.trueFalseAnswers?.[subK];
                                  const corr = tq.answerKey?.trueFalseKeys?.[subK];
                                  return (
                                    <td
                                      key={tq.id}
                                      className="border-r last:border-r-0 border-slate-200 p-2 text-center"
                                    >
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={isSubmitted}
                                          onClick={() =>
                                            updateAnswer(tq.id, (prev) => ({
                                              ...prev,
                                              trueFalseAnswers: {
                                                ...(prev.trueFalseAnswers || {}),
                                                [subK]: true,
                                              },
                                            }))
                                          }
                                          className={`rounded-lg px-2.5 py-1 text-xs font-bold border cursor-pointer ${
                                            cur === true
                                              ? 'bg-teal-600 text-white border-teal-600'
                                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                          }`}
                                        >
                                          Đúng
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isSubmitted}
                                          onClick={() =>
                                            updateAnswer(tq.id, (prev) => ({
                                              ...prev,
                                              trueFalseAnswers: {
                                                ...(prev.trueFalseAnswers || {}),
                                                [subK]: false,
                                              },
                                            }))
                                          }
                                          className={`rounded-lg px-2.5 py-1 text-xs font-bold border cursor-pointer ${
                                            cur === false
                                              ? 'bg-rose-600 text-white border-rose-600'
                                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                          }`}
                                        >
                                          Sai
                                        </button>
                                      </div>
                                      {isSubmitted && typeof corr === 'boolean' ? (
                                        <div className="mt-1 text-[11px] font-bold text-emerald-800">
                                          Đ/án: {corr ? 'Đúng' : 'Sai'}
                                        </div>
                                      ) : null}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })() : null}

                {/* BẢNG PHIẾU TRẢ LỜI / BẢNG ĐÁP ÁN CUỐI PHẦN TRẢ LỜI NGẮN */}
                {secQuestions.some((sq) => sq.questionType === 'short_answer') ? (() => {
                  const saSecQs = secQuestions.filter((sq) => sq.questionType === 'short_answer');
                  return (
                    <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/40 p-4 sm:p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-teal-950">
                          Bảng đáp án của em — Phần Trả lời ngắn
                        </h3>
                        <span className="text-xs text-slate-600">
                          {isSubmitted
                            ? 'Đối chiếu đáp số của em với đáp số chuẩn'
                            : 'Em có thể điền hoặc kiểm tra nhanh đáp số các câu ngay trong bảng'}
                        </span>
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-teal-200 bg-white">
                        <table className="min-w-full text-xs sm:text-sm border-collapse">
                          <thead className="bg-slate-100 font-bold text-slate-800">
                            <tr>
                              <th className="border-b border-r border-slate-200 px-3 py-2.5 text-left whitespace-nowrap">
                                Câu
                              </th>
                              {saSecQs.map((sq) => (
                                <th
                                  key={sq.id}
                                  className="border-b border-r last:border-r-0 border-slate-200 px-3 py-2.5 text-center whitespace-nowrap"
                                >
                                  {sq.questionLabel}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td className="border-r border-slate-200 px-3 py-2.5 font-bold text-teal-900 bg-slate-50 whitespace-nowrap">
                                Đáp số của em
                              </td>
                              {saSecQs.map((sq) => (
                                <td
                                  key={sq.id}
                                  className="border-r last:border-r-0 border-slate-200 p-2 text-center"
                                >
                                  <input
                                    type="text"
                                    disabled={isSubmitted}
                                    aria-label={`Đáp số ${sq.questionLabel}`}
                                    value={answers[sq.id]?.shortAnswerRaw || ''}
                                    onChange={(e) =>
                                      updateAnswer(sq.id, (prev) => ({
                                        ...prev,
                                        shortAnswerRaw: e.target.value,
                                      }))
                                    }
                                    placeholder="Điền số..."
                                    className="w-24 sm:w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                                  />
                                </td>
                              ))}
                            </tr>
                            {isSubmitted && attempt.canViewResultsAndKeys ? (
                              <tr className="border-t border-slate-200 bg-emerald-50/70">
                                <td className="border-r border-slate-200 px-3 py-2 font-bold text-emerald-900 whitespace-nowrap">
                                  Đáp số chuẩn
                                </td>
                                {saSecQs.map((sq) => (
                                  <td
                                    key={sq.id}
                                    className="border-r last:border-r-0 border-slate-200 px-3 py-2 text-center font-mono font-bold text-emerald-900"
                                  >
                                    {sq.answerKey?.acceptedShortAnswers?.join(' ; ') || '—'}
                                  </td>
                                ))}
                              </tr>
                            ) : null}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })() : null}
              </section>
            );
          })}
        </div>

        {/* Right sidebar: Quick Question Navigator */}
        <aside className="lg:col-span-3">
          <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Bảng tiến độ câu hỏi ({progressStats.complete}/{progressStats.total})
            </h2>

            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const st = isQuestionAnswered(q);
                let btnCls = 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400';
                if (st === 'complete') {
                  btnCls = 'border-teal-600 bg-teal-600 text-white font-bold';
                } else if (st === 'partial') {
                  btnCls = 'border-amber-400 bg-amber-50 text-amber-900 font-bold';
                }
                return (
                  <a
                    key={q.id}
                    href={`#question-${q.id}`}
                    title={`${q.questionLabel} (${
                      st === 'complete'
                        ? 'Đã làm xong'
                        : st === 'partial'
                        ? 'Chưa tích đủ 4 ý'
                        : 'Chưa trả lời'
                    })`}
                    className={`flex items-center justify-center rounded-lg border py-1.5 text-xs transition-colors ${btnCls}`}
                  >
                    {idx + 1}
                  </a>
                );
              })}
            </div>

            <div className="text-xs text-slate-500 space-y-1 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between">
                <span>Đã hoàn thành:</span>
                <strong className="text-teal-700">{progressStats.complete} câu</strong>
              </div>
              {progressStats.partial > 0 ? (
                <div className="flex items-center justify-between">
                  <span>Đúng/Sai chưa tích đủ 4 ý:</span>
                  <strong className="text-amber-700">{progressStats.partial} câu</strong>
                </div>
              ) : null}
              <div className="flex items-center justify-between">
                <span>Chưa trả lời:</span>
                <strong className="text-slate-700">{progressStats.unanswered} câu</strong>
              </div>
            </div>

            {!isSubmitted ? (
              <button
                type="button"
                onClick={() => confirmDialogRef.current?.showModal()}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Nộp bài ngay
              </button>
            ) : (
              <Link
                href="/"
                className="w-full inline-flex items-center justify-center rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Chọn đề ôn tập khác
              </Link>
            )}
          </div>
        </aside>
      </main>

      {/* Mobile Non-Overlapping Bottom Progress & Quick Question Jump Bar (pb-28 on <main> keeps all questions clear!) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-xs px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] shadow-lg">
        {mobileNavOpen ? (
          <div className="mb-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2.5 max-h-[50dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Chọn câu để chuyển nhanh ({progressStats.complete}/{progressStats.total} đã làm)
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700"
              >
                <X className="w-3.5 h-3.5 inline mr-0.5" />
                Đóng
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2">
              {questions.map((q, idx) => {
                const st = isQuestionAnswered(q);
                const btnCls =
                  st === 'complete'
                    ? 'border-teal-600 bg-teal-600 text-white font-bold'
                    : st === 'partial'
                    ? 'border-amber-400 bg-amber-50 text-amber-900 font-bold'
                    : 'border-slate-300 bg-white text-slate-700 font-semibold';
                return (
                  <a
                    key={q.id}
                    href={`#question-${q.id}`}
                    onClick={() => setMobileNavOpen(false)}
                    className={`min-h-[40px] flex items-center justify-center rounded-xl border text-xs ${btnCls}`}
                  >
                    {idx + 1}
                  </a>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-bold text-slate-800"
          >
            <LayoutGrid className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              Tiến độ: {progressStats.complete}/{progressStats.total} câu
            </span>
          </button>

          {!isSubmitted ? (
            <button
              type="button"
              onClick={() => confirmDialogRef.current?.showModal()}
              disabled={submitting}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white shadow-xs"
            >
              <Send className="w-4 h-4 shrink-0" />
              Nộp bài
            </button>
          ) : (
            <Link
              href="/"
              className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-xs sm:text-sm font-bold text-white"
            >
              Chọn đề khác
            </Link>
          )}
        </div>
      </div>

      {/* Native accessible confirmation <dialog> before submitting */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby="submit-confirm-title"
        className="m-auto max-w-md w-[92vw] rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <h1 id="submit-confirm-title" className="text-lg font-bold text-slate-900">
          Xác nhận nộp bài kiểm tra?
        </h1>
        <div className="mt-3 text-sm text-slate-600 space-y-2">
          <p>
            Em đã hoàn thành <strong>{progressStats.complete}</strong> /{' '}
            <strong>{progressStats.total}</strong> câu hỏi.
          </p>
          {progressStats.partial > 0 || progressStats.unanswered > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                {progressStats.partial > 0 ? (
                  <p>
                    • Còn <strong>{progressStats.partial} câu Đúng/Sai</strong> chưa tích đủ cả 4
                    mệnh đề a, b, c, d.
                  </p>
                ) : null}
                {progressStats.unanswered > 0 ? (
                  <p>
                    • Còn <strong>{progressStats.unanswered} câu</strong> chưa điền đáp án.
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          <p>Sau khi bấm Nộp bài, hệ thống sẽ chốt đáp án và chấm điểm ngay.</p>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <form method="dialog">
            <button
              value="cancel"
              autoFocus
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Xem lại bài
            </button>
          </form>
          <button
            type="button"
            onClick={executeSubmit}
            disabled={submitting}
            className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
          >
            {submitting ? 'Đang chấm điểm...' : 'Xác nhận Nộp bài'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
