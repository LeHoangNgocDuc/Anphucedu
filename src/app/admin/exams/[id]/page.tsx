'use client';

import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  FilePlus2,
  History,
  Link2,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { BlockListEditor } from '@/components/BlockListEditor';
import {
  FormulaEditorModal,
  type FormulaContentBlock,
} from '@/components/FormulaEditorModal';
import {
  QuestionEditorModal,
  type EditableAdminQuestion,
} from '@/components/QuestionEditorModal';
import { BrokenImageAlertBanner, RichBlocks } from '@/components/RichBlocks';
import { TikzEditorModal, type TikzContentBlock } from '@/components/TikzEditorModal';
import {
  PERIODIC_TERM_LABELS,
  type ContentBlock,
  type ContentCategory,
  type CurriculumMap,
  type ExamStatus,
  type ParseWarning,
  type PeriodicTerm,
  type ShortAnswerConfig,
} from '@/lib/types';

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function AdminExamPreviewPage() {
  const params = useParams<{ id: string }>();
  const examId = params?.id || '';
  const newVersionFileRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingContent, setSavingContent] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [hasUnsavedContent, setHasUnsavedContent] = useState(false);
  const [changeNote, setChangeNote] = useState('');
  const [catalog, setCatalog] = useState<CurriculumMap>({});

  const [exam, setExam] = useState<{
    id: string;
    examCode: string;
    title: string;
    subject: string;
    grade: string;
    contentCategory: ContentCategory;
    periodicTerm: PeriodicTerm | null;
    chapterName: string | null;
    lessonName: string | null;
    examInstructions: string;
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
    attemptCount: number;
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
      totalPoints: number;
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
      pointsPerQuestion: number;
      totalPoints: number;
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

  const [questions, setQuestions] = useState<EditableAdminQuestion[]>([]);
  const [unassignedAssets, setUnassignedAssets] = useState<
    Array<{ id: string; originalName: string; url: string }>
  >([]);
  const [serverMissingAssetIds, setServerMissingAssetIds] = useState<string[]>([]);
  const [clientBrokenAssetIds, setClientBrokenAssetIds] = useState<Record<string, boolean>>({});
  const [assetTargetQuestionMap, setAssetTargetQuestionMap] = useState<Record<string, string>>({});
  const [uploadingVersion, setUploadingVersion] = useState(false);

  // Modals for Editing Question, Editing Group Shared Stem, Adding Catalog Entry, and Quick Inline Formula Edit
  const [editingQuestion, setEditingQuestion] = useState<EditableAdminQuestion | null>(null);
  const [editingGroup, setEditingGroup] = useState<{
    id: string;
    sectionId: string;
    title: string;
    promptBlocks: ContentBlock[];
  } | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);

  const [quickFormulaEdit, setQuickFormulaEdit] = useState<{
    open: boolean;
    block: FormulaContentBlock | null;
    applyUpdate: ((next: FormulaContentBlock | null) => void) | null;
  }>({ open: false, block: null, applyUpdate: null });

  const [quickTikzEdit, setQuickTikzEdit] = useState<{
    open: boolean;
    block: TikzContentBlock | null;
    applyUpdate: ((next: TikzContentBlock | null) => void) | null;
  }>({ open: false, block: null, applyUpdate: null });

  const [newCatalogModal, setNewCatalogModal] = useState<{
    open: boolean;
    chapterName: string;
    lessonName: string;
  } | null>(null);

  const loadExamDetail = useCallback(
    async (versionId?: string) => {
      if (!examId) return;
      setLoading(true);
      setErrorMsg('');
      try {
        const url = versionId
          ? `/api/admin/exams/${examId}?versionId=${encodeURIComponent(versionId)}`
          : `/api/admin/exams/${examId}`;
        const [resp, curResp] = await Promise.all([fetch(url), fetch('/api/curriculum')]);
        if (curResp.ok) {
          const cData = await curResp.json();
          if (cData.catalog) setCatalog(cData.catalog);
        }
        if (resp.ok) {
          const data = await resp.json();
          setExam(data.exam);
          setSelectedVersion(data.selectedVersion);
          setVersions(data.versions || []);
          setSections(data.sections || []);
          setGroups(data.groups || []);
          setQuestions(data.questions || []);
          setUnassignedAssets(data.unassignedAssets || []);
          setServerMissingAssetIds(data.missingAssetIds || []);
          setClientBrokenAssetIds({});
          setHasUnsavedContent(false);
          setChangeNote('');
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

  const brokenImageCount = new Set([
    ...serverMissingAssetIds,
    ...Object.keys(clientBrokenAssetIds),
  ]).size;

  const computedActivePoints = Number(
    questions
      .filter((q) => (exam?.enableEssay ? true : q.questionType !== 'essay'))
      .reduce((acc, q) => acc + (Number(q.points) || 0), 0)
      .toFixed(2)
  );

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam) return;
    if (exam.status === 'published' && brokenImageCount > 0) {
      setErrorMsg(
        `Phát hiện ${brokenImageCount} hình vẽ không tải được. Vui lòng bấm "Sửa câu hỏi" để thay ảnh lỗi trước khi công khai đề.`
      );
      return;
    }

    setSaving(true);
    setNotice('');
    setErrorMsg('');
    try {
      const resp = await fetch(`/api/admin/exams/${exam.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: exam.title,
          grade: exam.grade,
          contentCategory: exam.contentCategory,
          periodicTerm: exam.contentCategory === 'periodic' ? exam.periodicTerm : null,
          chapterName: exam.contentCategory === 'regular' ? exam.chapterName : null,
          lessonName: exam.contentCategory === 'regular' ? exam.lessonName : null,
          examInstructions: exam.examInstructions,
          durationMinutes: exam.durationMinutes,
          status: exam.status,
          openAt: exam.openAt,
          closeAt: exam.closeAt,
          allowRetake: exam.allowRetake,
          enableEssay: exam.enableEssay,
          scoreReleaseMode: exam.scoreReleaseMode,
          scoresReleased: exam.scoresReleased,
          shortAnswerConfig: exam.shortAnswerConfig,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Không thể lưu thông tin đề.');
        return;
      }
      setNotice('Đã lưu thông tin phân loại, lịch mở/đóng và cấu hình đề.');
      if (!hasUnsavedContent) {
        await loadExamDetail(selectedVersion?.id);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditedContent = async (opts: {
    forceNewVersion?: boolean;
    publishAfterSave?: boolean;
  }) => {
    if (!exam || !selectedVersion) return;
    if (opts.publishAfterSave && brokenImageCount > 0) {
      setErrorMsg(
        `Không thể công khai vì còn ${brokenImageCount} hình vẽ lỗi. Vui lòng sửa hoặc thay hình trước.`
      );
      return;
    }

    setSavingContent(true);
    setNotice('');
    setErrorMsg('');
    try {
      const nextStatus: ExamStatus = opts.publishAfterSave
        ? 'published'
        : exam.status === 'published'
        ? 'published'
        : 'draft';

      const resp = await fetch(`/api/admin/exams/${exam.id}/content`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseVersionId: selectedVersion.id,
          forceNewVersion: opts.forceNewVersion,
          nextStatus,
          changeNote: changeNote.trim() || undefined,
          sections,
          groups,
          questions,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Không thể lưu nội dung chỉnh sửa.');
        return;
      }

      if (data.createdNewVersion) {
        setNotice(
          `Đã tạo Phiên bản mới v${data.versionNumber} thành công${
            data.preservedAttemptCount > 0
              ? ` (giữ nguyên toàn bộ ${data.preservedAttemptCount} bài làm & điểm số của phiên bản cũ)`
              : ''
          }!`
        );
      } else {
        setNotice(`Đã lưu chỉnh sửa nội dung đề trên phiên bản v${data.versionNumber}.`);
      }

      await loadExamDetail(data.versionId);
    } finally {
      setSavingContent(false);
    }
  };

  const handleApproveAndPublish = async () => {
    if (!exam || !selectedVersion) return;
    if (brokenImageCount > 0) {
      setErrorMsg(
        `Phát hiện ${brokenImageCount} hình vẽ lỗi chưa hiển thị được. Vui lòng bấm "Sửa câu hỏi" để thay ảnh trước khi công khai.`
      );
      return;
    }
    if (hasUnsavedContent) {
      await handleSaveEditedContent({ publishAfterSave: true });
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const resp = await fetch(`/api/admin/exams/${exam.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'approve_review_and_publish',
          versionId: selectedVersion.id,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Không thể công khai đề.');
        return;
      }
      setNotice('Đã xác nhận kiểm tra và công khai đề cho học sinh!');
      await loadExamDetail(selectedVersion.id);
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
    setErrorMsg('');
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
          setErrorMsg(`Không thể tạo phiên bản mới: ${out.errorMessage}`);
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

  const moveQuestionInSection = (questionId: string, dir: -1 | 1) => {
    const qObj = questions.find((q) => q.id === questionId);
    if (!qObj) return;
    const secQuestions = questions.filter((q) => q.sectionId === qObj.sectionId);
    const localIdx = secQuestions.findIndex((q) => q.id === questionId);
    const targetLocalIdx = localIdx + dir;
    if (targetLocalIdx < 0 || targetLocalIdx >= secQuestions.length) return;

    const reorderedSec = [...secQuestions];
    const tmp = reorderedSec[localIdx];
    reorderedSec[localIdx] = reorderedSec[targetLocalIdx];
    reorderedSec[targetLocalIdx] = tmp;

    // Renumber labels cleanly within this section if they use standard "Câu X"
    const relabeledSec = reorderedSec.map((item, idx2) => ({
      ...item,
      sectionQuestionNumber: idx2 + 1,
      questionLabel: /^Câu\s*\d+$/i.test(item.questionLabel.trim())
        ? `Câu ${idx2 + 1}`
        : item.questionLabel,
    }));

    // Rebuild global questions preserving section order
    const nextAll: EditableAdminQuestion[] = [];
    for (const sec of sections) {
      if (sec.id === qObj.sectionId) {
        nextAll.push(...relabeledSec);
      } else {
        nextAll.push(...questions.filter((x) => x.sectionId === sec.id));
      }
    }

    setQuestions(
      nextAll.map((item, gIdx) => ({
        ...item,
        questionNumber: gIdx + 1,
      }))
    );
    setHasUnsavedContent(true);
  };

  const addNewQuestionToSection = (sectionId: string, scoringRule: string) => {
    const qType =
      scoringRule === 'gdpt2018_true_false'
        ? 'true_false'
        : scoringRule === 'short_answer'
        ? 'short_answer'
        : scoringRule === 'essay'
        ? 'essay'
        : 'multiple_choice';
    const defaultPts =
      qType === 'true_false' || qType === 'essay'
        ? 1.0
        : qType === 'short_answer'
        ? 0.5
        : 0.25;
    const secCount = questions.filter((q) => q.sectionId === sectionId).length;
    const newQ: EditableAdminQuestion = {
      id: `new_q_${Date.now()}`,
      sectionId,
      groupId: null,
      questionNumber: questions.length + 1,
      sectionQuestionNumber: secCount + 1,
      questionLabel: `Câu ${secCount + 1}`,
      questionType: qType,
      points: defaultPts,
      isRequired: qType !== 'essay',
      stemBlocks: [{ type: 'text', text: 'Nhập nội dung câu hỏi mới...' }],
      choices:
        qType === 'multiple_choice'
          ? ['A', 'B', 'C', 'D'].map((l) => ({
              label: l,
              blocks: [{ type: 'text', text: `Phương án ${l}` }],
            }))
          : [],
      statements:
        qType === 'true_false'
          ? ['a', 'b', 'c', 'd'].map((l) => ({
              label: l,
              blocks: [{ type: 'text', text: `Mệnh đề ${l}` }],
            }))
          : [],
      answerHint:
        qType === 'short_answer'
          ? 'Chỉ điền số kết quả (chấp nhận cả dấu phẩy "," hoặc dấu chấm ".").'
          : null,
      needsReview: false,
      reviewNote: null,
      answerKey: {
        correctChoice: qType === 'multiple_choice' ? 'A' : null,
        trueFalseKeys:
          qType === 'true_false' ? { a: true, b: false, c: true, d: false } : null,
        acceptedShortAnswers: qType === 'short_answer' ? ['0'] : null,
        rubricBlocks: [],
      },
    };
    setEditingQuestion(newQ);
  };

  const deleteQuestion = (questionId: string, label: string) => {
    if (questions.length <= 1) {
      setErrorMsg('Đề phải giữ lại ít nhất 1 câu hỏi.');
      return;
    }
    if (!window.confirm(`Thầy có chắc muốn xóa ${label} khỏi phiên bản đang sửa không?`)) {
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== questionId));
    setHasUnsavedContent(true);
  };

  const handleAddCustomCatalogEntry = async () => {
    if (!exam || !exam.grade || !newCatalogModal?.chapterName.trim()) return;
    const resp = await fetch('/api/curriculum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grade: exam.grade,
        chapterName: newCatalogModal.chapterName.trim(),
        lessonName: newCatalogModal.lessonName.trim() || null,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data.catalog) setCatalog(data.catalog);
      setExam({
        ...exam,
        contentCategory: 'regular',
        chapterName: newCatalogModal.chapterName.trim(),
        lessonName: newCatalogModal.lessonName.trim() || null,
      });
      setNewCatalogModal(null);
    }
  };

  const groupById = new Map(groups.map((g) => [g.id, g]));
  const gradeChapters = exam?.grade ? catalog[exam.grade] || [] : [];
  const selectedChapterObj = gradeChapters.find((c) => c.chapterName === exam?.chapterName);
  const availableLessons = selectedChapterObj?.lessons || [];

  return (
    <AdminShell>
      {loading || !exam || !selectedVersion ? (
        <div className="p-12 text-center text-slate-500">Đang tải dữ liệu đề và trình chỉnh sửa...</div>
      ) : (
        <div className="space-y-6 pb-20">
          {/* Header & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700 mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Quay lại Danh sách Ngân hàng đề
              </Link>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 break-words">
                {exam.title}{' '}
                <span className="text-sm font-mono text-teal-700">
                  (v{selectedVersion.versionNumber} • Thang {computedActivePoints} điểm)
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
                  File Word gốc (.docx)
                </a>
              ) : null}

              {exam.status !== 'published' ? (
                <button
                  type="button"
                  onClick={handleApproveAndPublish}
                  disabled={saving || savingContent || brokenImageCount > 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer shadow-xs"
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

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm font-semibold text-rose-950"
            >
              {errorMsg}
            </div>
          ) : null}

          {/* Automatic Broken Image Safety Check before Publish */}
          <BrokenImageAlertBanner count={brokenImageCount} />

          {/* Unsaved Content Banner */}
          {hasUnsavedContent ? (
            <div className="sticky top-16 z-30 rounded-2xl border-2 border-teal-600 bg-white/95 backdrop-blur-xs p-4 shadow-lg flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  Thầy đang có thay đổi nội dung câu hỏi / công thức / thứ tự câu chưa lưu
                </div>
                <div className="text-xs text-slate-600">
                  {selectedVersion.attemptCount > 0 ? (
                    <span>
                      Phiên bản v{selectedVersion.versionNumber} đã có{' '}
                      <strong>{selectedVersion.attemptCount} bài làm</strong> → Hệ thống sẽ tự động{' '}
                      <strong>tạo Phiên bản mới v{versions[0]?.versionNumber + 1}</strong> để giữ nguyên 100% kết quả cũ.
                    </span>
                  ) : (
                    <span>
                      Phiên bản này chưa có học sinh làm → Có thể lưu nháp trực tiếp hoặc tạo phiên bản mới.
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Ghi chú chỉnh sửa (ví dụ: Sửa công thức Câu 3, đổi đáp án Câu 5)..."
                  className="mt-1 w-full max-w-md rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingContent}
                  onClick={() => loadExamDetail(selectedVersion.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Hủy thay đổi
                </button>

                {selectedVersion.attemptCount === 0 ? (
                  <button
                    type="button"
                    disabled={savingContent}
                    onClick={() => handleSaveEditedContent({ forceNewVersion: false })}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-white px-4 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingContent ? 'Đang lưu...' : `Lưu trực tiếp trên v${selectedVersion.versionNumber}`}
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={savingContent}
                  onClick={() => handleSaveEditedContent({ forceNewVersion: true })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingContent
                    ? 'Đang tạo phiên bản...'
                    : `Lưu thành Phiên bản mới v${(versions[0]?.versionNumber || selectedVersion.versionNumber) + 1}`}
                </button>
              </div>
            </div>
          ) : null}

          {/* Warnings & Unassigned Images Review Box */}
          {selectedVersion.warnings.length > 0 || unassignedAssets.length > 0 ? (
            <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 sm:p-5 space-y-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-bold text-amber-950">
                    Các mục hệ thống đánh dấu để giáo viên kiểm tra ({selectedVersion.warnings.length})
                  </h2>
                  <p className="text-xs text-amber-900 mt-0.5">
                    Thầy có thể bấm trực tiếp nút <strong>Sửa câu hỏi</strong> hoặc nút <strong>Sửa</strong> cạnh từng công thức để chỉnh lại ngay trên web, sau đó bấm <strong>Duyệt & Công khai đề</strong>.
                  </p>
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Sidebar: Classification, Schedule, Settings & Version History */}
            <div className="lg:col-span-4 space-y-6">
              <form
                onSubmit={handleSaveMetadata}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
              >
                <h2 className="text-base font-bold text-slate-900">
                  Thông tin phân loại & Trạng thái đề
                </h2>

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
                      onChange={(e) => {
                        const nextGrade = e.target.value;
                        setExam({
                          ...exam,
                          grade: nextGrade,
                          chapterName: null,
                          lessonName: null,
                        });
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                    >
                      <option value="">— Chưa phân loại —</option>
                      {['6', '7', '8', '9', '10', '11', '12', 'TS10', 'TNTHPT'].map((g) => (
                        <option key={g} value={g}>
                          {g === 'TS10'
                            ? 'TS10 (Tuyển sinh vào 10)'
                            : g === 'TNTHPT'
                            ? 'TNTHPT (Tốt nghiệp THPT)'
                            : `Toán ${g} (Khối ${g})`}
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

                <div>
                  <label htmlFor="ex-cat" className="block text-xs font-bold text-slate-700 mb-1">
                    Loại nội dung (Bộ lọc học sinh)
                  </label>
                  <select
                    id="ex-cat"
                    value={exam.contentCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as ContentCategory;
                      setExam({
                        ...exam,
                        contentCategory: nextCat,
                        periodicTerm: nextCat === 'periodic' ? exam.periodicTerm || 'GKI' : null,
                        chapterName: nextCat === 'regular' ? exam.chapterName : null,
                        lessonName: nextCat === 'regular' ? exam.lessonName : null,
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                  >
                    <option value="unclassified">— Chưa phân loại —</option>
                    <option value="regular">Ôn tập thường xuyên (Theo Chương → Bài)</option>
                    <option value="periodic">Kiểm tra định kỳ (GKI / CKI / GKII / CKII)</option>
                  </select>
                </div>

                {exam.contentCategory === 'periodic' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Kỳ kiểm tra định kỳ
                    </label>
                    <select
                      value={exam.periodicTerm || ''}
                      onChange={(e) =>
                        setExam({
                          ...exam,
                          periodicTerm: (e.target.value || null) as PeriodicTerm | null,
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                    >
                      <option value="">— Chọn kỳ kiểm tra —</option>
                      {(Object.keys(PERIODIC_TERM_LABELS) as PeriodicTerm[]).map((t) => (
                        <option key={t} value={t}>
                          {PERIODIC_TERM_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {exam.contentCategory === 'regular' ? (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-slate-700">
                          Chương (Danh mục thống nhất)
                        </label>
                        {exam.grade ? (
                          <button
                            type="button"
                            onClick={() =>
                              setNewCatalogModal({
                                open: true,
                                chapterName: exam.chapterName || '',
                                lessonName: '',
                              })
                            }
                            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-teal-700 hover:underline cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Thêm chương/bài
                          </button>
                        ) : null}
                      </div>
                      <select
                        value={exam.chapterName || ''}
                        disabled={!exam.grade}
                        onChange={(e) =>
                          setExam({
                            ...exam,
                            chapterName: e.target.value || null,
                            lessonName: null,
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">
                          {exam.grade ? '— Chọn chương —' : '— Chọn khối lớp trước —'}
                        </option>
                        {gradeChapters.map((c) => (
                          <option key={c.chapterName} value={c.chapterName}>
                            {c.chapterName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Bài học trong chương
                      </label>
                      <select
                        value={exam.lessonName || ''}
                        disabled={!exam.chapterName}
                        onChange={(e) =>
                          setExam({
                            ...exam,
                            lessonName: e.target.value || null,
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">— Tất cả bài / Ôn tập chung cả chương —</option>
                        {availableLessons.map((l) => (
                          <option key={l.lessonName} value={l.lessonName}>
                            {l.lessonName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : null}

                <div>
                  <label htmlFor="ex-inst" className="block text-xs font-bold text-slate-700 mb-1">
                    Hướng dẫn làm bài cho học sinh (tuỳ chọn)
                  </label>
                  <textarea
                    id="ex-inst"
                    rows={2}
                    value={exam.examInstructions || ''}
                    onChange={(e) => setExam({ ...exam, examInstructions: e.target.value })}
                    placeholder="Ví dụ: Học sinh đọc kỹ đề, kiểm tra đơn vị trước khi điền đáp số..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                  />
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
                    <option value="draft">Bản nháp (Ẩn khỏi học sinh)</option>
                    <option value="needs_review">Chờ giáo viên kiểm tra</option>
                    <option value="published">Đã công khai (Mở cho học sinh)</option>
                    <option value="archived">Đã lưu trữ</option>
                    <option value="trashed">Thùng rác (Đã xóa tạm)</option>
                  </select>
                </div>

                {/* Open / Close Schedule */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Hẹn giờ mở đề (tuỳ chọn)
                    </label>
                    <input
                      type="datetime-local"
                      value={toLocalDatetimeInput(exam.openAt)}
                      onChange={(e) =>
                        setExam({
                          ...exam,
                          openAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Hẹn giờ đóng đề (tuỳ chọn)
                    </label>
                    <input
                      type="datetime-local"
                      value={toLocalDatetimeInput(exam.closeAt)}
                      onChange={(e) =>
                        setExam({
                          ...exam,
                          closeAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    />
                  </div>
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
                      Chỉ cho học sinh thi 3 phần Trắc nghiệm (chấm tự động 100%)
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
                      Công bố điểm & lời giải ngay sau khi nộp bài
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
                      Trả lời ngắn: Cho phép phân số tương đương số thập phân (<code>4/5 = 0,8</code>)
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Đang lưu...' : 'Lưu phân loại & cấu hình'}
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
                      {uploadingVersion ? 'Đang nạp...' : 'Nạp DOCX mới'}
                    </label>
                  </div>
                </div>

                <p className="text-xs text-slate-500">
                  Khi sửa đề đã có học sinh làm hoặc nạp file cập nhật, phiên bản mới được tạo riêng — không làm mất bài làm và điểm của phiên bản cũ.
                </p>

                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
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
                        {v.changeNote ? (
                          <div className="text-slate-700 font-medium">{v.changeNote}</div>
                        ) : (
                          <div className="text-slate-600 truncate">Tệp: {v.sourceFilename}</div>
                        )}
                        <div className="text-slate-500">
                          {v.totalQuestions} câu • {v.totalPoints} điểm •{' '}
                          <strong>{v.attemptCount}</strong> bài làm
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {!isViewing ? (
                            <button
                              type="button"
                              onClick={() => loadExamDetail(v.id)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 cursor-pointer"
                            >
                              Xem & Sửa bản này
                            </button>
                          ) : null}
                          {!isCurrentActive ? (
                            <button
                              type="button"
                              onClick={() => handleSwitchVersion(v.id)}
                              className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white cursor-pointer"
                            >
                              Áp dụng bản v{v.versionNumber}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Right Main Column: Desktop vs Mobile Preview Toggle + Full Interactive Question & Formula Editor */}
            <div className="lg:col-span-8 space-y-4">
              {/* Viewport Mode Bar */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs sm:text-sm font-bold text-slate-800">
                  Xem trước & Sửa trực tiếp câu hỏi, công thức, hình vẽ:
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      previewViewport === 'desktop'
                        ? 'bg-white text-teal-800 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Máy tính
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      previewViewport === 'mobile'
                        ? 'bg-white text-teal-800 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Điện thoại (375px)
                  </button>
                </div>
              </div>

              {/* Viewport Frame */}
              <div
                className={
                  previewViewport === 'mobile'
                    ? 'mx-auto w-full max-w-[385px] rounded-[28px] border-[6px] border-slate-800 bg-slate-100 p-3 shadow-xl space-y-5 overflow-x-clip'
                    : 'space-y-6'
                }
              >
                {/* BẢNG ĐÁP ÁN TỔNG HỢP (TRẮC NGHIỆM, ĐÚNG/SAI, TRẢ LỜI NGẮN) CHO GIÁO VIÊN */}
                {questions.length > 0 ? (() => {
                  const mcqQs = questions.filter((q) => q.questionType === 'multiple_choice');
                  const tfQs = questions.filter((q) => q.questionType === 'true_false');
                  const saQs = questions.filter((q) => q.questionType === 'short_answer');
                  if (mcqQs.length === 0 && tfQs.length === 0 && saQs.length === 0) return null;
                  return (
                    <div className="rounded-2xl border border-teal-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
                      <h3 className="text-sm font-extrabold uppercase tracking-wide text-teal-900">
                        🔒 Bảng đáp án tổng hợp của đề (Giáo viên đối chiếu nhanh)
                      </h3>

                      {mcqQs.length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-slate-700">
                            Phần I. Trắc nghiệm nhiều phương án lựa chọn
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="min-w-full text-xs text-center border-collapse">
                              <thead className="bg-slate-100 font-bold text-slate-700">
                                <tr>
                                  <th className="border-b border-r border-slate-200 px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Câu
                                  </th>
                                  {mcqQs.map((mq) => (
                                    <th
                                      key={mq.id}
                                      className="border-b border-r last:border-r-0 border-slate-200 px-2.5 py-1.5 whitespace-nowrap"
                                    >
                                      {mq.questionLabel.replace(/^Câu\s*/i, '')}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                <tr className="bg-emerald-50/60 font-bold text-emerald-900">
                                  <td className="border-r border-slate-200 px-2.5 py-1.5 text-left whitespace-nowrap">
                                    Đáp án
                                  </td>
                                  {mcqQs.map((mq) => (
                                    <td
                                      key={mq.id}
                                      className="border-r last:border-r-0 border-slate-200 px-2.5 py-1.5"
                                    >
                                      {mq.answerKey.correctChoice || '—'}
                                    </td>
                                  ))}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : null}

                      {tfQs.length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-slate-700">
                            Phần II. Bảng đáp án Trắc nghiệm Đúng / Sai
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="min-w-full text-xs border-collapse">
                              <thead className="bg-slate-100 font-bold text-slate-700">
                                <tr>
                                  <th className="border-b border-r border-slate-200 px-3 py-1.5 text-left whitespace-nowrap">
                                    Ý
                                  </th>
                                  {tfQs.map((tq) => (
                                    <th
                                      key={tq.id}
                                      className="border-b border-r last:border-r-0 border-slate-200 px-3 py-1.5 text-center whitespace-nowrap"
                                    >
                                      {tq.questionLabel}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(['a', 'b', 'c', 'd'] as const).map((sk) => (
                                  <tr key={sk} className="border-b last:border-b-0 border-slate-200">
                                    <td className="border-r border-slate-200 px-3 py-1.5 font-bold text-teal-900 bg-slate-50 whitespace-nowrap">
                                      {sk})
                                    </td>
                                    {tfQs.map((tq) => {
                                      const kv = tq.answerKey.trueFalseKeys?.[sk];
                                      return (
                                        <td
                                          key={tq.id}
                                          className={`border-r last:border-r-0 border-slate-200 px-3 py-1.5 text-center font-bold ${
                                            kv === true
                                              ? 'text-emerald-800'
                                              : kv === false
                                              ? 'text-rose-700'
                                              : 'text-amber-700'
                                          }`}
                                        >
                                          {kv === true ? 'Đúng' : kv === false ? 'Sai' : 'Chưa rõ'}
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
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-slate-700">
                            Phần III. Bảng đáp án Trả lời ngắn
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="min-w-full text-xs text-center border-collapse">
                              <thead className="bg-slate-100 font-bold text-slate-700">
                                <tr>
                                  <th className="border-b border-r border-slate-200 px-3 py-1.5 text-left whitespace-nowrap">
                                    Câu
                                  </th>
                                  {saQs.map((sq) => (
                                    <th
                                      key={sq.id}
                                      className="border-b border-r last:border-r-0 border-slate-200 px-3 py-1.5 whitespace-nowrap"
                                    >
                                      {sq.questionLabel}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                <tr className="bg-emerald-50/60 font-bold text-emerald-900">
                                  <td className="border-r border-slate-200 px-3 py-1.5 text-left whitespace-nowrap">
                                    Đáp số
                                  </td>
                                  {saQs.map((sq) => (
                                    <td
                                      key={sq.id}
                                      className="border-r last:border-r-0 border-slate-200 px-3 py-1.5 font-mono"
                                    >
                                      {sq.answerKey.acceptedShortAnswers?.join(' ; ') || '—'}
                                    </td>
                                  ))}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })() : null}

                {sections.map((sec) => {
                  const secQuestions = questions.filter((q) => q.sectionId === sec.id);
                  const isExcludedEssaySection =
                    !exam.enableEssay && sec.scoringRule === 'essay';
                  const renderedGroups = new Set<string>();
                  const isEditingSecHeader = editingSectionId === sec.id;

                  return (
                    <section
                      key={sec.id}
                      className={`space-y-4 ${isExcludedEssaySection ? 'opacity-75' : ''}`}
                    >
                      <div className="rounded-2xl bg-slate-900 text-white px-4 sm:px-5 py-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
                            {sec.partLabel}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {isExcludedEssaySection ? (
                              <span className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                                Đang ẩn khỏi bài thi HS (Chế độ 3 phần Trắc nghiệm)
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingSectionId(isEditingSecHeader ? null : sec.id)
                              }
                              className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                            >
                              {isEditingSecHeader ? 'Xong tiêu đề phần' : 'Sửa tiêu đề phần'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingGroup({
                                  id: `grp_${Date.now()}`,
                                  sectionId: sec.id,
                                  title: 'Thông tin / Hình dùng chung cho nhóm câu',
                                  promptBlocks: [{ type: 'text', text: '' }],
                                })
                              }
                              className="rounded-lg bg-teal-500/20 border border-teal-400/40 px-2.5 py-1 text-xs font-semibold text-teal-200 hover:bg-teal-500/30 cursor-pointer"
                            >
                              + Nhóm dẫn chung
                            </button>
                          </div>
                        </div>

                        {isEditingSecHeader ? (
                          <div className="space-y-2 pt-1 text-slate-900">
                            <input
                              type="text"
                              value={sec.title}
                              onChange={(e) => {
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id ? { ...s, title: e.target.value } : s
                                  )
                                );
                                setHasUnsavedContent(true);
                              }}
                              className="w-full rounded-lg bg-white px-3 py-1.5 text-sm font-bold"
                            />
                            <textarea
                              rows={2}
                              value={sec.instructions}
                              onChange={(e) => {
                                setSections((prev) =>
                                  prev.map((s) =>
                                    s.id === sec.id ? { ...s, instructions: e.target.value } : s
                                  )
                                );
                                setHasUnsavedContent(true);
                              }}
                              placeholder="Hướng dẫn làm bài của phần này..."
                              className="w-full rounded-lg bg-white px-3 py-1.5 text-xs"
                            />
                          </div>
                        ) : (
                          <>
                            <h2 className="text-base sm:text-lg font-bold">{sec.title}</h2>
                            {sec.instructions ? (
                              <p className="text-xs text-slate-300">{sec.instructions}</p>
                            ) : null}
                          </>
                        )}
                      </div>

                      {secQuestions.map((q, secLocalIdx) => {
                        const grp = q.groupId ? groupById.get(q.groupId) : null;
                        const showGroup = Boolean(grp && !renderedGroups.has(grp.id));
                        if (grp) renderedGroups.add(grp.id);

                        return (
                          <React.Fragment key={q.id}>
                            {showGroup && grp ? (
                              <div className="rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-4 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-xs font-bold uppercase text-teal-800">
                                    {grp.title}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setEditingGroup({ ...grp })}
                                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-bold text-teal-800 hover:bg-teal-50 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Sửa đoạn dẫn chung
                                  </button>
                                </div>
                                <RichBlocks
                                  blocks={grp.promptBlocks}
                                  onImageLoadError={(aid) =>
                                    setClientBrokenAssetIds((prev) => ({ ...prev, [aid]: true }))
                                  }
                                  onEditFormulaAtIndex={(bIdx, fBlk) =>
                                    setQuickFormulaEdit({
                                      open: true,
                                      block: fBlk,
                                      applyUpdate: (nextBlk) => {
                                        setGroups((prev) =>
                                          prev.map((g) => {
                                            if (g.id !== grp.id) return g;
                                            const copy = [...g.promptBlocks];
                                            if (nextBlk) copy[bIdx] = nextBlk;
                                            else copy.splice(bIdx, 1);
                                            return { ...g, promptBlocks: copy };
                                          })
                                        );
                                        setHasUnsavedContent(true);
                                      },
                                    })
                                  }
                                />
                              </div>
                            ) : null}

                            <article
                              className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-2xs space-y-4 ${
                                q.needsReview ? 'border-amber-400' : 'border-slate-200'
                              }`}
                            >
                              {/* Question Header + Edit / Reorder / Delete Toolbar */}
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white">
                                    {q.questionLabel}
                                  </span>
                                  <span className="text-xs text-slate-500">
                                    ({q.points} điểm •{' '}
                                    {q.questionType === 'multiple_choice'
                                      ? 'Trắc nghiệm ABCD'
                                      : q.questionType === 'true_false'
                                      ? 'Đúng / Sai 4 ý'
                                      : q.questionType === 'short_answer'
                                      ? 'Trả lời ngắn'
                                      : 'Tự luận'}
                                    )
                                  </span>
                                  {q.needsReview ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      Cần kiểm tra
                                    </span>
                                  ) : null}
                                </div>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingQuestion(q)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-teal-50 border border-teal-300 px-2.5 py-1 text-xs font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    Sửa nguyên câu
                                  </button>
                                  <button
                                    type="button"
                                    disabled={secLocalIdx === 0}
                                    title="Đưa câu này lên trên"
                                    onClick={() => moveQuestionInSection(q.id, -1)}
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={secLocalIdx === secQuestions.length - 1}
                                    title="Đưa câu này xuống dưới"
                                    onClick={() => moveQuestionInSection(q.id, 1)}
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Xóa câu hỏi này"
                                    onClick={() => deleteQuestion(q.id, q.questionLabel)}
                                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {q.reviewNote ? (
                                <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
                                  <strong>Ghi chú kiểm tra:</strong> {q.reviewNote}
                                </div>
                              ) : null}

                              {/* Question Stem with 1-Click Formula Edit & Broken Image Detector */}
                              <div className="text-base text-slate-900">
                                <RichBlocks
                                  blocks={q.stemBlocks}
                                  onImageLoadError={(aid) =>
                                    setClientBrokenAssetIds((prev) => ({ ...prev, [aid]: true }))
                                  }
                                  onEditTikzAtIndex={(bIdx, tBlk) =>
                                    setQuickTikzEdit({
                                      open: true,
                                      block: tBlk,
                                      applyUpdate: (nextBlk) => {
                                        setQuestions((prev) =>
                                          prev.map((item) => {
                                            if (item.id !== q.id) return item;
                                            const copy = [...item.stemBlocks];
                                            if (nextBlk) copy[bIdx] = nextBlk;
                                            else copy.splice(bIdx, 1);
                                            return { ...item, stemBlocks: copy, needsReview: false };
                                          })
                                        );
                                        setHasUnsavedContent(true);
                                      },
                                    })
                                  }
                                  onEditFormulaAtIndex={(bIdx, fBlk) =>
                                    setQuickFormulaEdit({
                                      open: true,
                                      block: fBlk,
                                      applyUpdate: (nextBlk) => {
                                        setQuestions((prev) =>
                                          prev.map((item) => {
                                            if (item.id !== q.id) return item;
                                            const copy = [...item.stemBlocks];
                                            if (nextBlk) copy[bIdx] = nextBlk;
                                            else copy.splice(bIdx, 1);
                                            return { ...item, stemBlocks: copy, needsReview: false };
                                          })
                                        );
                                        setHasUnsavedContent(true);
                                      },
                                    })
                                  }
                                />
                              </div>

                              {/* Choices Preview */}
                              {q.questionType === 'multiple_choice' ? (
                                <div
                                  className={
                                    previewViewport === 'mobile'
                                      ? 'grid grid-cols-1 gap-2'
                                      : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                                  }
                                >
                                  {q.choices.map((ch, cIdx) => {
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
                                        <RichBlocks
                                          blocks={ch.blocks}
                                          className="inline"
                                          onImageLoadError={(aid) =>
                                            setClientBrokenAssetIds((prev) => ({
                                              ...prev,
                                              [aid]: true,
                                            }))
                                          }
                                          onEditFormulaAtIndex={(bIdx, fBlk) =>
                                            setQuickFormulaEdit({
                                              open: true,
                                              block: fBlk,
                                              applyUpdate: (nextBlk) => {
                                                setQuestions((prev) =>
                                                  prev.map((item) => {
                                                    if (item.id !== q.id) return item;
                                                    const nextChoices = [...item.choices];
                                                    const copyBlocks = [...nextChoices[cIdx].blocks];
                                                    if (nextBlk) copyBlocks[bIdx] = nextBlk;
                                                    else copyBlocks.splice(bIdx, 1);
                                                    nextChoices[cIdx] = {
                                                      ...nextChoices[cIdx],
                                                      blocks: copyBlocks,
                                                    };
                                                    return { ...item, choices: nextChoices };
                                                  })
                                                );
                                                setHasUnsavedContent(true);
                                              },
                                            })
                                          }
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : null}

                              {/* True/False Preview */}
                              {q.questionType === 'true_false' ? (
                                <div className="space-y-2">
                                  {q.statements.map((st, sIdx) => {
                                    const keyVal = q.answerKey.trueFalseKeys?.[st.label];
                                    return (
                                      <div
                                        key={st.label}
                                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-sm"
                                      >
                                        <div className="min-w-0">
                                          <span className="font-bold text-teal-800 mr-1.5">
                                            {st.label})
                                          </span>
                                          <RichBlocks
                                            blocks={st.blocks}
                                            className="inline"
                                            onImageLoadError={(aid) =>
                                              setClientBrokenAssetIds((prev) => ({
                                                ...prev,
                                                [aid]: true,
                                              }))
                                            }
                                            onEditFormulaAtIndex={(bIdx, fBlk) =>
                                              setQuickFormulaEdit({
                                                open: true,
                                                block: fBlk,
                                                applyUpdate: (nextBlk) => {
                                                  setQuestions((prev) =>
                                                    prev.map((item) => {
                                                      if (item.id !== q.id) return item;
                                                      const nextSts = [...item.statements];
                                                      const copyBlocks = [...nextSts[sIdx].blocks];
                                                      if (nextBlk) copyBlocks[bIdx] = nextBlk;
                                                      else copyBlocks.splice(bIdx, 1);
                                                      nextSts[sIdx] = {
                                                        ...nextSts[sIdx],
                                                        blocks: copyBlocks,
                                                      };
                                                      return { ...item, statements: nextSts };
                                                    })
                                                  );
                                                  setHasUnsavedContent(true);
                                                },
                                              })
                                            }
                                          />
                                        </div>
                                        <button
                                          type="button"
                                          title="Bấm để đổi nhanh Đúng / Sai"
                                          onClick={() => {
                                            setQuestions((prev) =>
                                              prev.map((item) =>
                                                item.id === q.id
                                                  ? {
                                                      ...item,
                                                      needsReview: false,
                                                      answerKey: {
                                                        ...item.answerKey,
                                                        trueFalseKeys: {
                                                          ...(item.answerKey.trueFalseKeys || {}),
                                                          [st.label]: keyVal !== true,
                                                        },
                                                      },
                                                    }
                                                  : item
                                              )
                                            );
                                            setHasUnsavedContent(true);
                                          }}
                                          className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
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
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : null}

                              {/* TEACHER-ONLY ANSWER KEY & RUBRIC PANEL */}
                              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-2 text-xs sm:text-sm">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-teal-950">
                                    🔒 Đáp án & Hướng dẫn chấm:
                                  </span>

                                  {q.questionType === 'multiple_choice' ? (
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs text-slate-600">Đáp án đúng:</span>
                                      {(['A', 'B', 'C', 'D'] as const).map((letter) => (
                                        <button
                                          key={letter}
                                          type="button"
                                          onClick={() => {
                                            setQuestions((prev) =>
                                              prev.map((item) =>
                                                item.id === q.id
                                                  ? {
                                                      ...item,
                                                      needsReview: false,
                                                      answerKey: {
                                                        ...item.answerKey,
                                                        correctChoice: letter,
                                                      },
                                                    }
                                                  : item
                                              )
                                            );
                                            setHasUnsavedContent(true);
                                          }}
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
                                      {q.answerKey.acceptedShortAnswers?.join(' ; ') || '(Chưa có)'}
                                    </div>
                                  ) : null}
                                </div>

                                {q.answerKey.rubricBlocks && q.answerKey.rubricBlocks.length > 0 ? (
                                  <details className="pt-1">
                                    <summary className="cursor-pointer text-xs font-semibold text-teal-800">
                                      Xem lời giải / hướng dẫn chấm
                                    </summary>
                                    <div className="mt-2 rounded-lg bg-white p-3 border border-teal-100">
                                      <RichBlocks
                                        blocks={q.answerKey.rubricBlocks}
                                        onImageLoadError={(aid) =>
                                          setClientBrokenAssetIds((prev) => ({
                                            ...prev,
                                            [aid]: true,
                                          }))
                                        }
                                        onEditTikzAtIndex={(bIdx, tBlk) =>
                                          setQuickTikzEdit({
                                            open: true,
                                            block: tBlk,
                                            applyUpdate: (nextBlk) => {
                                              setQuestions((prev) =>
                                                prev.map((item) => {
                                                  if (item.id !== q.id) return item;
                                                  const copy = [
                                                    ...(item.answerKey.rubricBlocks || []),
                                                  ];
                                                  if (nextBlk) copy[bIdx] = nextBlk;
                                                  else copy.splice(bIdx, 1);
                                                  return {
                                                    ...item,
                                                    answerKey: {
                                                      ...item.answerKey,
                                                      rubricBlocks: copy,
                                                    },
                                                  };
                                                })
                                              );
                                              setHasUnsavedContent(true);
                                            },
                                          })
                                        }
                                        onEditFormulaAtIndex={(bIdx, fBlk) =>
                                          setQuickFormulaEdit({
                                            open: true,
                                            block: fBlk,
                                            applyUpdate: (nextBlk) => {
                                              setQuestions((prev) =>
                                                prev.map((item) => {
                                                  if (item.id !== q.id) return item;
                                                  const copy = [
                                                    ...(item.answerKey.rubricBlocks || []),
                                                  ];
                                                  if (nextBlk) copy[bIdx] = nextBlk;
                                                  else copy.splice(bIdx, 1);
                                                  return {
                                                    ...item,
                                                    answerKey: {
                                                      ...item.answerKey,
                                                      rubricBlocks: copy,
                                                    },
                                                  };
                                                })
                                              );
                                              setHasUnsavedContent(true);
                                            },
                                          })
                                        }
                                      />
                                    </div>
                                  </details>
                                ) : null}
                              </div>
                            </article>
                          </React.Fragment>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => addNewQuestionToSection(sec.id, sec.scoringRule)}
                        className="w-full rounded-2xl border-2 border-dashed border-slate-300 bg-white/70 py-3 text-xs sm:text-sm font-bold text-slate-700 hover:border-teal-500 hover:text-teal-800 hover:bg-teal-50/40 cursor-pointer"
                      >
                        + Thêm câu hỏi mới vào {sec.partLabel}
                      </button>
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Question Editor Modal */}
      <QuestionEditorModal
        open={Boolean(editingQuestion)}
        question={editingQuestion}
        examVersionId={selectedVersion?.id}
        availableGroups={groups
          .filter((g) => !editingQuestion || g.sectionId === editingQuestion.sectionId)
          .map((g) => ({ id: g.id, title: g.title }))}
        onSave={(updatedQ) => {
          setQuestions((prev) => {
            const exists = prev.some((x) => x.id === updatedQ.id);
            if (exists) {
              return prev.map((x) => (x.id === updatedQ.id ? updatedQ : x));
            }
            return [...prev, updatedQ];
          });
          setEditingQuestion(null);
          setHasUnsavedContent(true);
        }}
        onClose={() => setEditingQuestion(null)}
      />

      {/* Quick Inline Formula Editor Modal */}
      <FormulaEditorModal
        open={quickFormulaEdit.open}
        initialBlock={quickFormulaEdit.block}
        examVersionId={selectedVersion?.id}
        onSave={(updatedBlk) => {
          quickFormulaEdit.applyUpdate?.(updatedBlk);
          setQuickFormulaEdit({ open: false, block: null, applyUpdate: null });
        }}
        onDelete={() => {
          quickFormulaEdit.applyUpdate?.(null);
          setQuickFormulaEdit({ open: false, block: null, applyUpdate: null });
        }}
        onClose={() => setQuickFormulaEdit({ open: false, block: null, applyUpdate: null })}
      />

      {/* Quick Inline TikZ Geometry Editor Modal */}
      <TikzEditorModal
        open={quickTikzEdit.open}
        initialBlock={quickTikzEdit.block}
        onSave={(updatedBlk) => {
          quickTikzEdit.applyUpdate?.(updatedBlk);
          setQuickTikzEdit({ open: false, block: null, applyUpdate: null });
        }}
        onDelete={() => {
          quickTikzEdit.applyUpdate?.(null);
          setQuickTikzEdit({ open: false, block: null, applyUpdate: null });
        }}
        onClose={() => setQuickTikzEdit({ open: false, block: null, applyUpdate: null })}
      />

      {/* Shared Group Stem Editor Modal */}
      {editingGroup ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900">
              Nội dung dẫn chung / Hình dùng chung của nhóm câu
            </h3>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tiêu đề nhóm câu
              </label>
              <input
                type="text"
                value={editingGroup.title}
                onChange={(e) =>
                  setEditingGroup({ ...editingGroup, title: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              />
            </div>
            <BlockListEditor
              label="Đoạn dẫn chung, bảng số liệu hoặc hình vẽ dùng chung:"
              blocks={editingGroup.promptBlocks}
              examVersionId={selectedVersion?.id}
              onChange={(promptBlocks) =>
                setEditingGroup({ ...editingGroup, promptBlocks })
              }
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingGroup(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setGroups((prev) => {
                    const exists = prev.some((g) => g.id === editingGroup.id);
                    return exists
                      ? prev.map((g) => (g.id === editingGroup.id ? editingGroup : g))
                      : [...prev, editingGroup];
                  });
                  setEditingGroup(null);
                  setHasUnsavedContent(true);
                }}
                className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                Áp dụng nhóm câu
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Add Unified Catalog Chapter/Lesson Modal */}
      {newCatalogModal?.open && exam ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Thêm Chương / Bài vào Danh mục thống nhất (Toán {exam.grade})
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên Chương
                </label>
                <input
                  type="text"
                  value={newCatalogModal.chapterName}
                  onChange={(e) =>
                    setNewCatalogModal({ ...newCatalogModal, chapterName: e.target.value })
                  }
                  placeholder="Chương ..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên Bài học (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={newCatalogModal.lessonName}
                  onChange={(e) =>
                    setNewCatalogModal({ ...newCatalogModal, lessonName: e.target.value })
                  }
                  placeholder="Bài ..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewCatalogModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleAddCustomCatalogEntry}
                className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Lưu & Chọn
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
