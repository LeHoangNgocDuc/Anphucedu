'use client';

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Play,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Footer, Navbar } from '@/components/Navbar';

interface ExamOverview {
  id: string;
  examCode: string;
  title: string;
  subject: string;
  grade: string;
  contentCategory?: string;
  periodicLabel?: string | null;
  chapterName?: string | null;
  lessonName?: string | null;
  examInstructions?: string | null;
  semester: string;
  topic: string;
  durationMinutes: number;
  versionNumber: number;
  allowRetake: boolean;
  enableEssay: boolean;
  scoreReleaseMode: string;
  schoolHeader: string | null;
  totalQuestions: number;
  totalPoints: number;
  breakdown: Array<{ questionType: string; count: number; points: number }>;
}

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Phần I — Trắc nghiệm 4 lựa chọn (A, B, C, D)',
  true_false: 'Phần II — Trắc nghiệm Đúng / Sai (4 ý a, b, c, d — chấm lũy tiến)',
  short_answer: 'Phần III — Trắc nghiệm Trả lời ngắn (điền số kết quả)',
  essay: 'Phần IV — Tự luận',
};

export default function ExamStartPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const examId = params?.id || '';

  const [exam, setExam] = useState<ExamOverview | null>(null);
  const [classList, setClassList] = useState<string[]>([]);
  const [existingAttemptId, setExistingAttemptId] = useState<string | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notFoundMsg, setNotFoundMsg] = useState('');

  const [studentCode, setStudentCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!examId) return;
    (async () => {
      setLoading(true);
      try {
        const resp = await fetch(`/api/student/exams/${examId}`);
        const data = await resp.json();
        if (!resp.ok) {
          setNotFoundMsg(data.error || 'Không tìm thấy đề ôn tập.');
          return;
        }
        setExam(data.exam);
        const classes: string[] = data.classList || [];
        setClassList(classes);
        setExistingAttemptId(data.existingInProgressAttemptId || null);
        setCompletedCount(data.completedAttemptCount || 0);

        if (data.studentSession) {
          setStudentCode(data.studentSession.studentCode || '');
          setFullName(data.studentSession.fullName || '');
          setClassName(data.studentSession.className || classes[0] || '');
        } else if (classes.length > 0) {
          const gradeMatch = classes.find((c) => c.startsWith(String(data.exam.grade)));
          setClassName(gradeMatch || classes[0]);
        }
      } catch {
        setNotFoundMsg('Không thể kết nối tới máy chủ. Vui lòng thử lại.');
      } finally {
        setLoading(false);
      }
    })();
  }, [examId]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const resp = await fetch(`/api/student/exams/${examId}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentCode,
          fullName,
          className,
          pin,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Không thể bắt đầu bài làm.');
        setSubmitting(false);
        return;
      }
      router.push(`/lam-bai/${data.attemptId}`);
    } catch {
      setErrorMsg('Mất kết nối mạng. Vui lòng kiểm tra kết nối và bấm lại.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto max-w-4xl w-full px-4 sm:px-6 py-8 flex-1">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700 mb-5"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Quay lại danh sách đề
        </Link>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
            Đang tải thông tin đề...
          </div>
        ) : notFoundMsg || !exam ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-red-600 mx-auto" />
            <p className="text-base font-semibold text-red-900">{notFoundMsg}</p>
            <Link
              href="/"
              className="inline-flex items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Về trang chủ chọn đề khác
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left column: Exam details & rules */}
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className="rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-800 border border-teal-200">
                    {exam.grade === 'TS10' || exam.grade === 'TNTHPT'
                      ? exam.grade
                      : `Toán Khối ${exam.grade}`}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {exam.semester}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-mono text-slate-600">
                    Mã đề: {exam.examCode} (v{exam.versionNumber})
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{exam.title}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {exam.periodicLabel
                    ? `Kỳ kiểm tra: ${exam.periodicLabel}`
                    : exam.chapterName
                    ? [exam.chapterName, exam.lessonName].filter(Boolean).join(' → ')
                    : `Chủ đề: ${exam.topic}`}
                </p>

                {exam.examInstructions ? (
                  <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs sm:text-sm text-teal-950">
                    <strong>Hướng dẫn của giáo viên:</strong> {exam.examInstructions}
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-4 rounded-xl bg-slate-50 p-3.5 text-sm">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <Clock className="w-4 h-4 text-teal-600" />
                    Thời gian: {exam.durationMinutes} phút
                  </div>
                  <div className="font-semibold text-slate-800">
                    Tổng số: {exam.totalQuestions} câu ({exam.totalPoints} điểm)
                  </div>
                </div>

                <div className="mt-5">
                  <h2 className="text-sm font-bold text-slate-900 mb-2.5">Cấu trúc bài làm:</h2>
                  <ul className="space-y-2 text-sm">
                    {exam.breakdown.map((b) => (
                      <li
                        key={b.questionType}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5"
                      >
                        <span className="font-medium text-slate-800">
                          {TYPE_LABELS[b.questionType] || b.questionType}
                        </span>
                        <span className="shrink-0 font-semibold text-teal-700 ml-2">
                          {b.count} câu ({b.points} đ)
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-sm text-amber-950 space-y-2">
                <h2 className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-700" />
                  Lưu ý quan trọng để không mất điểm đáng tiếc:
                </h2>
                <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-amber-900">
                  <li>
                    <strong>Phần I (Trắc nghiệm ABCD):</strong> Chọn 1 đáp án đúng nhất.
                  </li>
                  <li>
                    <strong>Phần II (Đúng / Sai):</strong> Bắt buộc chọn <strong>Đúng</strong> hoặc{' '}
                    <strong>Sai</strong> cho đủ cả 4 ý <code>a, b, c, d</code> (1 ý đúng: 0,1đ • 2
                    ý: 0,25đ • 3 ý: 0,5đ • 4 ý: 1,0đ).
                  </li>
                  <li>
                    <strong>Phần III (Trả lời ngắn):</strong> Chỉ điền <strong>số kết quả</strong>{' '}
                    (ví dụ: <code>-63</code>, <code>0,8</code> hoặc <code>0.8</code>). Không gõ thêm
                    chữ như <code>x =</code> hay đơn vị.
                  </li>
                  <li>
                    Bài làm được <strong>tự động lưu tạm</strong>; nếu lỡ tải lại trang hoặc rớt
                    mạng, em mở lại vẫn giữ nguyên các câu đã chọn.
                  </li>
                </ul>
              </div>
            </div>

            {/* Right column: Student identity & PIN form */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                {existingAttemptId ? (
                  <div className="mb-5 rounded-xl border border-teal-300 bg-teal-50 p-4 space-y-2.5">
                    <p className="text-sm font-bold text-teal-950">
                      Em đang có một bài làm dở chưa nộp!
                    </p>
                    <Link
                      href={`/lam-bai/${existingAttemptId}`}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Tiếp tục bài đang làm dở
                    </Link>
                  </div>
                ) : null}

                <h2 id="start-form-heading" className="text-lg font-bold text-slate-900 mb-1">
                  Thông tin học sinh vào thi
                </h2>
                <p className="text-xs text-slate-500 mb-4">
                  {completedCount > 0
                    ? `Em đã hoàn thành đề này ${completedCount} lần.`
                    : 'Điền đúng thông tin để giáo viên ghi nhận điểm theo lớp.'}
                </p>

                {errorMsg ? (
                  <div
                    role="alert"
                    className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs sm:text-sm text-red-800 font-medium"
                  >
                    {errorMsg}
                  </div>
                ) : null}

                <form
                  aria-labelledby="start-form-heading"
                  onSubmit={handleStart}
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="student-class"
                      className="block text-sm font-semibold text-slate-800 mb-1"
                    >
                      Lớp <span aria-hidden="true" className="text-red-600">*</span>
                    </label>
                    <select
                      id="student-class"
                      name="className"
                      required
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                    >
                      {classList.map((cls) => (
                        <option key={cls} value={cls}>
                          Lớp {cls}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="student-code"
                      className="block text-sm font-semibold text-slate-800 mb-1"
                    >
                      Mã học sinh / Số thứ tự <span aria-hidden="true" className="text-red-600">*</span>
                    </label>
                    <input
                      id="student-code"
                      name="studentCode"
                      type="text"
                      required
                      minLength={2}
                      maxLength={32}
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value)}
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      placeholder="VD: HS01 hoặc 05"
                      aria-describedby="code-hint"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900"
                    />
                    <span id="code-hint" className="block text-xs text-slate-500 mt-1">
                      Dùng thống nhất 1 mã của riêng em trong lớp.
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="student-name"
                      className="block text-sm font-semibold text-slate-800 mb-1"
                    >
                      Họ và tên đầy đủ <span aria-hidden="true" className="text-red-600">*</span>
                    </label>
                    <input
                      id="student-name"
                      name="fullName"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="VD: Nguyễn Minh An"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-slate-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-pin"
                      className="block text-sm font-semibold text-slate-800 mb-1"
                    >
                      Mã PIN bảo vệ bài làm (4–6 chữ số){' '}
                      <span aria-hidden="true" className="text-red-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="student-pin"
                        name="pin"
                        type="password"
                        inputMode="numeric"
                        pattern="\d{4,6}"
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                        placeholder="Nhập 4–6 chữ số dễ nhớ (VD: 1234)"
                        aria-describedby="pin-hint"
                        className="w-full rounded-xl border border-slate-300 pl-9 pr-3.5 py-2.5 text-slate-900"
                      />
                      <KeyRound
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                    </div>
                    <span id="pin-hint" className="block text-xs text-slate-500 mt-1">
                      Lần đầu em tự đặt mã PIN 4–6 số; các lần sau nhập đúng mã PIN này để bạn khác không vào nhầm mã học sinh của em.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-base font-bold text-white hover:bg-teal-700 disabled:opacity-60 cursor-pointer shadow-xs"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    {submitting ? 'Đang mở đề...' : 'Bắt đầu làm bài ngay'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
