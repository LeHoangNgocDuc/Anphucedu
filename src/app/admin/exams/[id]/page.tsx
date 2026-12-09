'use client';

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FilePlus2,
  History,
  Link2,
  Save,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { RichBlocks } from '@/components/RichBlocks';
import type {
  ChoiceItem,
  ContentBlock,
  ExamStatus,
  ParseWarning,
  ShortAnswerConfig,
  SubStatementItem,
} from '@/lib/types';

interface AdminQuestionDetail {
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
  needsReview: boolean;
  reviewNote: string | null;
  answerKey: {
    correctChoice?: string | null;
    trueFalseKeys?: Record<string, boolean> | null;
    acceptedShortAnswers?: string[] | null;
    rubricBlocks: ContentBlock[];
  };
}

export default function AdminExamPreviewPage() {
  const params = useParams<{ id: string }>();
  const examId = params?.id || '';
  const newVersionFileRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const [exam, setExam] = useState<{
    id: string;
    examCode: string;
    title: string;
    subject: string;
    grade: string;
    semester: string;
    topic: string;
    durationMinutes: number;
    status: ExamStatus;
    currentVersionId: string | null;
    activeVersionNumber: number;
    allowRetake: boolean;
    enableEssay: boolean;
    scoreReleaseMode: string;
    scoresReleased: boolean;
    openAt: string | null;
    closeAt: string | null;
    shortAnswerConfig: ShortAnswerConfig;
    schoolHeader: string | null;
    teacherNote: string | null;
  } | null>(null);

  const [selectedVersion, setSelectedVersion] = useState<{
    id: string;
    versionNumber: number;
    sourceFilename: string;
    sourceAssetId: string | null;
    totalQuestions: number;
    totalPoints: number;
    hasEssay: boolean;
    warnings: ParseWarning[];
    createdAt: string;
  } | null>(null);

  const [versions, setVersions] = useState<
    Array<{
      id: string;
      versionNumber: number;
      sourceFilename: string;
      sourceAssetId: string | null;
      totalQuestions: number;
      warningCount: number;
      isVisibleToStudents: boolean;
      attemptCount: number;
      changeNote: string | null;
      createdAt: string;
    }>
  >([]);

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

  const [questions, setQuestions] = useState<AdminQuestionDetail[]>([]);
  const [unassignedAssets, setUnassignedAssets] = useState<
    Array<{ id: string; originalName: string; url: string }>
  >([]);
  const [assetTargetQuestionMap, setAssetTargetQuestionMap] = useState<Record<string, string>>({});
  const [uploadingVersion, setUploadingVersion] = useState(false);

  const loadExamDetail = useCallback(
    async (versionId?: string) => {
      if (!examId) return;
      setLoading(true);
      try {
        const url = versionId
          ? `/api/admin/exams/${examId}?versionId=${encodeURIComponent(versionId)}`
          : `/api/admin/exams/${examId}`;
        const resp = await fetch(url);
        if (resp.ok) {
          const data = await resp.json();
          setExam(data.exam);
          setSelectedVersion(data.selectedVersion);
          setVersions(data.versions || []);
          setSections(data.sections || []);
          setGroups(data.groups || []);
          setQuestions(data.questions || []);
          setUnassignedAssets(data.unassignedAssets || []);
        }
      } finally {
        setLoading(false);
      }
    },
    [examId]
  );

  useEffect(() => {
    loadExamDetail();
  }, [loadExamDetail]);

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam) return;
    setSaving(true);
    setNotice('');
    try {
      const resp = await fetch(`/api/admin/exams/${exam.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: exam.title,
          grade: exam.grade,
          semester: exam.semester,
          topic: exam.topic,
          durationMinutes: exam.durationMinutes,
          status: exam.status,
          allowRetake: exam.allowRetake,
          enableEssay: exam.enableEssay,
          scoreReleaseMode: exam.scoreReleaseMode,
          scoresReleased: exam.scoresReleased,
          shortAnswerConfig: exam.shortAnswerConfig,
        }),
      });
      if (resp.ok) {
        setNotice('Đã lưu thông tin phân loại và cấu hình đề.');
        await loadExamDetail(selectedVersion?.id);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleApproveAndPublish = async () => {
    if (!exam || !selectedVersion) return;
    setSaving(true);
    try {
      const resp = await fetch(`/api/admin/exams/${exam.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'approve_review_and_publish',
          versionId: selectedVersion.id,
        }),
      });
      if (resp.ok) {
        setNotice('Đã xác nhận kiểm tra và công khai đề cho học sinh!');
        await loadExamDetail(selectedVersion.id);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchVersion = async (versionId: string) => {
    if (!exam) return;
    const resp = await fetch(`/api/admin/exams/${exam.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'switch_version',
        versionId,
      }),
    });
    if (resp.ok) {
      setNotice('Đã chuyển phiên bản đề đang áp dụng cho học sinh (lịch sử bài làm cũ vẫn giữ nguyên).');
      await loadExamDetail(versionId);
    }
  };

  const handleUploadNewVersion = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !exam) return;
    const file = fileList[0];
    setUploadingVersion(true);
    setNotice('');
    try {
      const fd = new FormData();
      fd.set('targetExamId', exam.id);
      fd.set('enableEssay', String(exam.enableEssay));
      fd.set('autoPublish', String(exam.status === 'published'));
      fd.set('file', file);

      const resp = await fetch('/api/admin/import', {
        method: 'POST',
        body: fd,
      });
      const data = await resp.json();
      if (resp.ok && data.outcomes?.[0]) {
        const out = data.outcomes[0];
        if (out.status === 'duplicate') {
          setNotice('Tệp vừa chọn trùng 100% nội dung với phiên bản đã có — không tạo bản trùng.');
        } else if (out.status === 'failed') {
          setNotice(`Không thể tạo phiên bản mới: ${out.errorMessage}`);
        } else {
          setNotice(`Đã tạo phiên bản mới v${out.versionNumber} từ tệp "${file.name}".`);
          await loadExamDetail(out.examVersionId);
        }
      }
    } finally {
      setUploadingVersion(false);
      if (newVersionFileRef.current) newVersionFileRef.current.value = '';
    }
  };

  const handleLinkAsset = async (assetId: string) => {
    const targetQId = assetTargetQuestionMap[assetId];
    if (!targetQId || !exam) return;
    const resp = await fetch(`/api/admin/exams/${exam.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'link_asset_to_question',
        assetId,
        questionId: targetQId,
      }),
    });
    if (resp.ok) {
      setNotice('Đã gắn hình minh họa vào câu hỏi được chọn.');
      await loadExamDetail(selectedVersion?.id);
    }
  };

  const handleVerifyAnswerKey = async (
    q: AdminQuestionDetail,
    override: {
      correctChoice?: string;
      acceptedShortAnswers?: string[];
    }
  ) => {
    if (!exam) return;
    const resp = await fetch(`/api/admin/exams/${exam.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_question_key',
        questionId: q.id,
        ...override,
      }),
    });
    if (resp.ok) {
      setNotice(`Đã cập nhật & xác nhận đáp án cho ${q.questionLabel}.`);
      await loadExamDetail(selectedVersion?.id);
    }
  };

  const groupById = new Map(groups.map((g) => [g.id, g]));

  return (
    <AdminShell>
      {loading || !exam || !selectedVersion ? (
        <div className="p-12 text-center text-slate-500">Đang tải bản xem trước đề...</div>
      ) : (
        <div className="space-y-6">
          {/* Header & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700 mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Quay lại Danh sách Ngân hàng đề
              </Link>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                {exam.title}{' '}
                <span className="text-sm font-mono text-teal-700">
                  (Phiên bản đang xem: v{selectedVersion.versionNumber})
                </span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedVersion.sourceAssetId ? (
                <a
                  href={`/api/assets/${selectedVersion.sourceAssetId}?download=1`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Download className="w-4 h-4 text-teal-700" />
                  Tải file Word nguồn (.docx) đối chiếu
                </a>
              ) : null}

              {exam.status !== 'published' ? (
                <button
                  type="button"
                  onClick={handleApproveAndPublish}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-teal-700 cursor-pointer shadow-xs"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Duyệt & Công khai đề cho Học sinh
                </button>
              ) : (
                <Link
                  href={`/de/${exam.id}`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Mở trang thi của Học sinh
                </Link>
              )}
            </div>
          </div>

          {notice ? (
            <div
              role="status"
              className="rounded-xl border border-teal-300 bg-teal-50 p-3.5 text-sm font-semibold text-teal-950"
            >
              {notice}
            </div>
          ) : null}

          {/* Warnings & Unassigned Images Review Box */}
          {selectedVersion.warnings.length > 0 || unassignedAssets.length > 0 ? (
            <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base font-bold text-amber-950">
                      Các mục hệ thống đánh dấu để giáo viên kiểm tra ({selectedVersion.warnings.length})
                    </h2>
                    <p className="text-xs text-amber-900 mt-0.5">
                      Hệ thống giữ nguyên 100% nội dung gốc của file Word và không tự suy đoán. Sau khi đối chiếu xong, thầy có thể bấm <strong>Duyệt & Công khai đề</strong>.
                    </p>
                  </div>
                </div>
              </div>

              {selectedVersion.warnings.length > 0 ? (
                <ul className="list-disc pl-6 text-xs sm:text-sm text-amber-950 space-y-1">
                  {selectedVersion.warnings.map((w, i) => (
                    <li key={i}>{w.message}</li>
                  ))}
                </ul>
              ) : null}

              {unassignedAssets.length > 0 ? (
                <div className="space-y-3 pt-2 border-t border-amber-200">
                  <h3 className="text-sm font-bold text-amber-950">
                    Hình ảnh chưa xác định thuộc câu nào — Chọn câu để gắn:
                  </h3>
                  {unassignedAssets.map((ua) => (
                    <div
                      key={ua.id}
                      className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-3 border border-amber-200"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ua.url}
                        alt={ua.originalName}
                        className="h-20 w-auto object-contain rounded border border-slate-200 p-1"
                      />
                      <div className="flex-1 min-w-[200px] flex flex-wrap items-center gap-2">
                        <select
                          value={assetTargetQuestionMap[ua.id] || ''}
                          onChange={(e) =>
                            setAssetTargetQuestionMap((prev) => ({
                              ...prev,
                              [ua.id]: e.target.value,
                            }))
                          }
                          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        >
                          <option value="">-- Chọn câu hỏi cần gắn hình --</option>
                          {questions.map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.questionLabel} (Câu #{q.questionNumber})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleLinkAsset(ua.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          Gắn hình vào câu này
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Sidebar: Classification, Settings & Version History */}
            <div className="lg:col-span-4 space-y-6">
              <form
                onSubmit={handleSaveMetadata}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  Thông tin phân loại & Cài đặt thi
                </h2>
                <p className="text-xs text-slate-500">
                  Các thao tác tại đây chỉ cập nhật phân loại và quy chế thi, không làm thay đổi nội dung gốc của đề Word.
                </p>

                <div>
                  <label htmlFor="ex-title" className="block text-xs font-bold text-slate-700 mb-1">
                    Tên đề hiển thị
                  </label>
                  <input
                    id="ex-title"
                    type="text"
                    required
                    value={exam.title}
                    onChange={(e) => setExam({ ...exam, title: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ex-grade" className="block text-xs font-bold text-slate-700 mb-1">
                      Khối lớp
                    </label>
                    <select
                      id="ex-grade"
                      value={exam.grade}
                      onChange={(e) => setExam({ ...exam, grade: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {['6', '7', '8', '9', '10', '11', '12'].map((g) => (
                        <option key={g} value={g}>
                          Khối {g}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="ex-dur" className="block text-xs font-bold text-slate-700 mb-1">
                      Thời lượng (phút)
                    </label>
                    <input
                      id="ex-dur"
                      type="number"
                      min={5}
                      max={300}
                      value={exam.durationMinutes}
                      onChange={(e) =>
                        setExam({ ...exam, durationMinutes: Number(e.target.value || 60) })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ex-sem" className="block text-xs font-bold text-slate-700 mb-1">
                      Học kỳ
                    </label>
                    <select
                      id="ex-sem"
                      value={exam.semester}
                      onChange={(e) => setExam({ ...exam, semester: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="Giữa học kỳ 1">Giữa học kỳ 1</option>
                      <option value="Học kỳ 1">Học kỳ 1</option>
                      <option value="Giữa học kỳ 2">Giữa học kỳ 2</option>
                      <option value="Học kỳ 2">Học kỳ 2</option>
                      <option value="Ôn thi vào 10">Ôn thi vào 10</option>
                      <option value="Ôn thi THPT">Ôn thi THPT</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="ex-status" className="block text-xs font-bold text-slate-700 mb-1">
                      Trạng thái đề
                    </label>
                    <select
                      id="ex-status"
                      value={exam.status}
                      onChange={(e) =>
                        setExam({ ...exam, status: e.target.value as ExamStatus })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                    >
                      <option value="draft">Bản nháp (Ẩn khỏi HS)</option>
                      <option value="needs_review">Cần kiểm tra</option>
                      <option value="published">Đã công khai (Mở cho HS)</option>
                      <option value="archived">Đã lưu trữ</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="ex-topic" className="block text-xs font-bold text-slate-700 mb-1">
                    Chương / Chủ đề
                  </label>
                  <input
                    id="ex-topic"
                    type="text"
                    value={exam.topic}
                    onChange={(e) => setExam({ ...exam, topic: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2.5 border-t border-slate-100 pt-3 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!exam.enableEssay}
                      onChange={(e) => setExam({ ...exam, enableEssay: !e.target.checked })}
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span className="font-semibold text-slate-800">
                      Chỉ cho học sinh thi 3 phần Trắc nghiệm (chấm điểm tự động 100%)
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exam.allowRetake}
                      onChange={(e) => setExam({ ...exam, allowRetake: e.target.checked })}
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span className="font-semibold text-slate-800">
                      Cho phép học sinh làm lại nhiều lần để ôn tập
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exam.scoreReleaseMode === 'immediate'}
                      onChange={(e) =>
                        setExam({
                          ...exam,
                          scoreReleaseMode: e.target.checked
                            ? 'immediate'
                            : 'after_teacher_release',
                          scoresReleased: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span className="font-semibold text-slate-800">
                      Công bố điểm & lời giải ngay sau khi học sinh nộp bài
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(exam.shortAnswerConfig?.commaDotEquivalent ?? true)}
                      onChange={(e) =>
                        setExam({
                          ...exam,
                          shortAnswerConfig: {
                            ...exam.shortAnswerConfig,
                            commaDotEquivalent: e.target.checked,
                          },
                        })
                      }
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span className="text-slate-700">
                      Trả lời ngắn: Coi dấu phẩy (<code>0,8</code>) và dấu chấm (<code>0.8</code>) như nhau
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(exam.shortAnswerConfig?.allowFractionEquivalent)}
                      onChange={(e) =>
                        setExam({
                          ...exam,
                          shortAnswerConfig: {
                            ...exam.shortAnswerConfig,
                            allowFractionEquivalent: e.target.checked,
                          },
                        })
                      }
                      className="w-4 h-4 accent-teal-600"
                    />
                    <span className="text-slate-700">
                      Trả lời ngắn: Cho phép phân số tương đương số thập phân (VD:{' '}
                      <code>4/5 = 0,8</code>)
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Đang lưu...' : 'Lưu thông tin & cấu hình'}
                </button>
              </form>

              {/* Version History & Rollback */}
              <section
                id="versions"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-teal-600" />
                    Lịch sử Phiên bản ({versions.length})
                  </h2>
                  <div>
                    <input
                      ref={newVersionFileRef}
                      type="file"
                      accept=".docx"
                      onChange={(e) => handleUploadNewVersion(e.target.files)}
                      className="sr-only"
                      id="upload-new-ver"
                    />
                    <label
                      htmlFor="upload-new-ver"
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-50 border border-teal-300 px-2.5 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      {uploadingVersion ? 'Đang nạp...' : 'Tạo phiên bản mới'}
                    </label>
                  </div>
                </div>

                <p className="text-xs text-slate-500">
                  Khi nạp bản cập nhật của đề, hệ thống tạo phiên bản mới mà không xóa bài làm hay điểm số của phiên bản cũ.
                </p>

                <div className="space-y-2.5">
                  {versions.map((v) => {
                    const isCurrentActive = exam.currentVersionId === v.id;
                    const isViewing = selectedVersion.id === v.id;
                    return (
                      <div
                        key={v.id}
                        className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                          isViewing
                            ? 'border-teal-500 bg-teal-50/50'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-sm text-slate-900">
                            Phiên bản v{v.versionNumber}
                          </span>
                          {isCurrentActive ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                              Đang áp dụng
                            </span>
                          ) : null}
                        </div>
                        <div className="text-slate-600 truncate">Tệp: {v.sourceFilename}</div>
                        <div className="text-slate-500">
                          {v.totalQuestions} câu • {v.attemptCount} bài làm gắn phiên bản này
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {!isViewing ? (
                            <button
                              type="button"
                              onClick={() => loadExamDetail(v.id)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 cursor-pointer"
                            >
                              Xem bản này
                            </button>
                          ) : null}
                          {!isCurrentActive ? (
                            <button
                              type="button"
                              onClick={() => handleSwitchVersion(v.id)}
                              className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white cursor-pointer"
                            >
                              Quay lại dùng bản v{v.versionNumber}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Right Main Column: Full Exam Preview + Teacher Answer Key & Rubric */}
            <div className="lg:col-span-8 space-y-6">
              {sections.map((sec) => {
                const secQuestions = questions.filter((q) => q.sectionId === sec.id);
                const isExcludedEssaySection =
                  !exam.enableEssay && sec.scoringRule === 'essay';
                const renderedGroups = new Set<string>();

                return (
                  <section
                    key={sec.id}
                    className={`space-y-4 ${isExcludedEssaySection ? 'opacity-75' : ''}`}
                  >
                    <div className="rounded-2xl bg-slate-900 text-white px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
                          {sec.partLabel}
                        </span>
                        {isExcludedEssaySection ? (
                          <span className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                            Đang ẩn khỏi bài thi Học sinh (Chế độ chỉ thi 3 phần Trắc nghiệm)
                          </span>
                        ) : null}
                      </div>
                      <h2 className="text-base sm:text-lg font-bold mt-0.5">{sec.title}</h2>
                      {sec.instructions ? (
                        <p className="mt-1 text-xs text-slate-300">{sec.instructions}</p>
                      ) : null}
                    </div>

                    {secQuestions.map((q) => {
                      const grp = q.groupId ? groupById.get(q.groupId) : null;
                      const showGroup = Boolean(grp && !renderedGroups.has(grp.id));
                      if (grp) renderedGroups.add(grp.id);

                      return (
                        <React.Fragment key={q.id}>
                          {showGroup && grp ? (
                            <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-4">
                              <div className="text-xs font-bold uppercase text-teal-800 mb-1.5">
                                {grp.title}
                              </div>
                              <RichBlocks blocks={grp.promptBlocks} />
                            </div>
                          ) : null}

                          <article
                            className={`rounded-2xl border bg-white p-5 shadow-2xs space-y-4 ${
                              q.needsReview ? 'border-amber-400' : 'border-slate-200'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                              <div className="flex items-center gap-2">
                                <span className="rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white">
                                  {q.questionLabel}
                                </span>
                                <span className="text-xs text-slate-500">
                                  ({q.points} điểm •{' '}
                                  {q.questionType === 'multiple_choice'
                                    ? 'Trắc nghiệm 4 lựa chọn'
                                    : q.questionType === 'true_false'
                                    ? 'Đúng / Sai 4 ý'
                                    : q.questionType === 'short_answer'
                                    ? 'Trả lời ngắn'
                                    : 'Tự luận'}
                                  )
                                </span>
                              </div>
                              {q.needsReview ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  Cần kiểm tra
                                </span>
                              ) : null}
                            </div>

                            {q.reviewNote ? (
                              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
                                <strong>Ghi chú kiểm tra:</strong> {q.reviewNote}
                              </div>
                            ) : null}

                            {/* Question Stem */}
                            <div className="text-base text-slate-900">
                              <RichBlocks blocks={q.stemBlocks} />
                            </div>

                            {/* Choices Preview */}
                            {q.questionType === 'multiple_choice' ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {q.choices.map((ch) => {
                                  const isCorrect = q.answerKey.correctChoice === ch.label;
                                  return (
                                    <div
                                      key={ch.label}
                                      className={`rounded-xl border p-3 text-sm ${
                                        isCorrect
                                          ? 'border-emerald-500 bg-emerald-50/70'
                                          : 'border-slate-200 bg-slate-50/40'
                                      }`}
                                    >
                                      <span className="font-bold text-teal-800 mr-1.5">
                                        {ch.label}.
                                      </span>
                                      <RichBlocks blocks={ch.blocks} className="inline" />
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}

                            {/* True/False Preview */}
                            {q.questionType === 'true_false' ? (
                              <div className="space-y-2">
                                {q.statements.map((st) => {
                                  const keyVal = q.answerKey.trueFalseKeys?.[st.label];
                                  return (
                                    <div
                                      key={st.label}
                                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-sm"
                                    >
                                      <div>
                                        <span className="font-bold text-teal-800 mr-1.5">
                                          {st.label})
                                        </span>
                                        <RichBlocks blocks={st.blocks} className="inline" />
                                      </div>
                                      <span
                                        className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${
                                          keyVal === true
                                            ? 'bg-emerald-100 text-emerald-900'
                                            : keyVal === false
                                            ? 'bg-rose-100 text-rose-900'
                                            : 'bg-amber-100 text-amber-900'
                                        }`}
                                      >
                                        {keyVal === true
                                          ? 'Đúng'
                                          : keyVal === false
                                          ? 'Sai'
                                          : 'Chưa rõ'}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}

                            {/* TEACHER-ONLY ANSWER KEY & RUBRIC PANEL */}
                            <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-2 text-xs sm:text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-teal-950">
                                  🔒 Khu vực Giáo viên — Đáp án & Hướng dẫn chấm:
                                </span>

                                {q.questionType === 'multiple_choice' ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-slate-600">Đáp án đúng:</span>
                                    {(['A', 'B', 'C', 'D'] as const).map((letter) => (
                                      <button
                                        key={letter}
                                        type="button"
                                        onClick={() =>
                                          handleVerifyAnswerKey(q, { correctChoice: letter })
                                        }
                                        className={`w-7 h-7 rounded-lg text-xs font-bold cursor-pointer ${
                                          q.answerKey.correctChoice === letter
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                                        }`}
                                      >
                                        {letter}
                                      </button>
                                    ))}
                                  </div>
                                ) : null}

                                {q.questionType === 'short_answer' ? (
                                  <div className="font-bold text-emerald-800">
                                    Đáp số chuẩn:{' '}
                                    {q.answerKey.acceptedShortAnswers?.join(' ; ') ||
                                      '(Chưa có)'}
                                  </div>
                                ) : null}
                              </div>

                              {q.answerKey.rubricBlocks && q.answerKey.rubricBlocks.length > 0 ? (
                                <details className="pt-1">
                                  <summary className="cursor-pointer text-xs font-semibold text-teal-800">
                                    Xem lời giải / hướng dẫn chấm từ file Word gốc
                                  </summary>
                                  <div className="mt-2 rounded-lg bg-white p-3 border border-teal-100">
                                    <RichBlocks blocks={q.answerKey.rubricBlocks} />
                                  </div>
                                </details>
                              ) : null}
                            </div>
                          </article>
                        </React.Fragment>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
