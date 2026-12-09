'use client';

import {
  ArrowRight,
  BookCheck,
  Clock,
  FileSpreadsheet,
  Filter,
  History,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { Footer, Navbar } from '@/components/Navbar';

interface StudentExamItem {
  id: string;
  examCode: string;
  title: string;
  subject: string;
  grade: string;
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
const SEMESTERS = [
  'Giữa học kỳ 1',
  'Học kỳ 1',
  'Giữa học kỳ 2',
  'Học kỳ 2',
  'Ôn thi vào 10',
  'Ôn thi THPT',
];

export default function StudentHomePage() {
  const [exams, setExams] = useState<StudentExamItem[]>([]);
  const [myAttempts, setMyAttempts] = useState<MyAttemptItem[]>([]);
  const [studentSession, setStudentSession] = useState<{
    studentCode: string;
    fullName: string;
    className: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [grade, setGrade] = useState('');
  const [semester, setSemester] = useState('');
  const [topic, setTopic] = useState('');
  const [q, setQ] = useState('');

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (grade) sp.set('grade', grade);
      if (semester) sp.set('semester', semester);
      if (topic) sp.set('topic', topic);
      if (q) sp.set('q', q);

      const resp = await fetch(`/api/student/exams?${sp.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        setExams(data.exams || []);
        setMyAttempts(data.myAttempts || []);
        setStudentSession(data.studentSession || null);
      }
    } finally {
      setLoading(false);
    }
  }, [grade, semester, topic, q]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero banner */}
      <section className="bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 text-white py-10 px-4">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-teal-100 mb-3">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Chuẩn cấu trúc đề Toán mới (Trắc nghiệm 4 lựa chọn • Đúng/Sai • Trả lời ngắn)
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">
              Ngân Hàng Đề Ôn Tập & Kiểm Tra Toán Trực Tuyến
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-teal-100">
              Chọn khối lớp, học kỳ và đề ôn tập bên dưới để bắt đầu làm bài trên điện thoại hoặc máy tính. Công thức Toán và hình vẽ được hiển thị sắc nét, có thể bấm để phóng to.
            </p>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 py-8 flex-1 space-y-8">
        {/* Student's active session & recent attempts */}
        {studentSession && myAttempts.length > 0 ? (
          <section
            aria-labelledby="my-attempts-heading"
            className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2
                id="my-attempts-heading"
                className="text-base font-bold text-teal-950 flex items-center gap-2"
              >
                <History className="w-4 h-4 text-teal-700" aria-hidden="true" />
                Bài làm gần đây của {studentSession.fullName} ({studentSession.className} — Mã:{' '}
                {studentSession.studentCode})
              </h2>
            </div>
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
                      Phiên bản v{att.versionNumber} • Lần {att.attemptNumber} •{' '}
                      {att.status === 'in_progress' ? (
                        <span className="text-amber-700 font-medium">Đang làm dở</span>
                      ) : (
                        <span className="text-teal-700 font-medium">Đã nộp</span>
                      )}
                    </p>
                  </div>
                  {att.canSeeScore && att.totalScore !== null ? (
                    <div className="shrink-0 text-right">
                      <span className="inline-block rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white">
                        {att.totalScore}/{att.maxScore} đ
                      </span>
                    </div>
                  ) : (
                    <ArrowRight className="w-4 h-4 text-teal-700 shrink-0" />
                  )}
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Filter bar wrapped in <search> per Modern Web Guidance */}
        <search className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadExams();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
          >
            <div>
              <label
                htmlFor="filter-grade"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Khối lớp
              </label>
              <select
                id="filter-grade"
                name="grade"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
              >
                <option value="">Tất cả khối (6 – 12)</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>
                    Khối {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-semester"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Học kỳ / Kỳ thi
              </label>
              <select
                id="filter-semester"
                name="semester"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
              >
                <option value="">Tất cả học kỳ</option>
                {SEMESTERS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-topic"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Chương / Chủ đề
              </label>
              <input
                id="filter-topic"
                name="topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="VD: Số nguyên, Hình học..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="filter-q"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Tên đề hoặc Mã đề
              </label>
              <div className="relative">
                <input
                  id="filter-q"
                  name="q"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="Tìm tên đề, mã đề..."
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm text-slate-900"
                />
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 transition-colors cursor-pointer"
              >
                <Filter className="w-4 h-4" aria-hidden="true" />
                Lọc đề
              </button>
              {grade || semester || topic || q ? (
                <button
                  type="button"
                  onClick={() => {
                    setGrade('');
                    setSemester('');
                    setTopic('');
                    setQ('');
                  }}
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Xóa lọc
                </button>
              ) : null}
            </div>
          </form>
        </search>

        {/* Exam Grid */}
        <section aria-labelledby="exam-list-heading">
          <div className="flex items-center justify-between mb-4">
            <h2 id="exam-list-heading" className="text-lg font-bold text-slate-900">
              Danh sách đề đang mở ({exams.length})
            </h2>
          </div>

          {loading ? (
            <div
              role="status"
              className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500"
            >
              Đang tải danh sách đề ôn tập...
            </div>
          ) : exams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
              <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-base font-semibold text-slate-800">
                Chưa có đề nào được công khai khớp với bộ lọc hiện tại
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Nếu bạn là giáo viên, hãy truy cập mục{' '}
                <Link href="/admin" className="text-teal-700 font-semibold underline">
                  Quản trị Giáo viên
                </Link>{' '}
                để nạp đề Word (.docx) và bật trạng thái Công khai cho học sinh.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {exams.map((exam) => (
                <article
                  key={exam.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:shadow-md hover:border-teal-400 transition-all"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span className="inline-flex items-center rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 border border-teal-200">
                        Toán Khối {exam.grade}
                      </span>
                      <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                        {exam.semester}
                      </span>
                      <span className="ml-auto text-xs font-mono text-slate-400">
                        v{exam.versionNumber}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                      {exam.title}
                    </h3>

                    <p className="mt-1.5 text-xs text-slate-500">
                      Chủ đề: <span className="font-medium text-slate-700">{exam.topic}</span> • Mã
                      đề: <code className="font-mono text-slate-700">{exam.examCode}</code>
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-600 border-t border-slate-100 pt-3">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Clock className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                        {exam.durationMinutes} phút
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium">
                        <BookCheck className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                        {exam.questionCount} câu ({exam.totalPoints} điểm)
                      </span>
                      <span className="text-slate-500">
                        {exam.allowRetake ? 'Cho phép luyện lại' : 'Làm 1 lần'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5">
                    <Link
                      href={`/de/${exam.id}`}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 transition-colors"
                    >
                      Chọn đề & Vào làm bài
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
