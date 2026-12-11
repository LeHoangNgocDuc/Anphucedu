'use client';

import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  Edit3,
  Eye,
  FileUp,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Save,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import type {
  AnalyzedDocxClassificationPreview,
  ImportClassificationOverride,
} from '@/lib/docx/importer';
import {
  PERIODIC_TERM_LABELS,
  type ContentCategory,
  type CurriculumMap,
  type ParseWarning,
  type PeriodicTerm,
} from '@/lib/types';

interface JobRecord {
  id: string;
  batch_id: string;
  filename: string;
  relative_path: string;
  file_size: number;
  status: 'queued' | 'processing' | 'success' | 'duplicate' | 'needs_review' | 'failed';
  progress_percent: number;
  step_message: string;
  exam_id: string | null;
  exam_version_id: string | null;
  version_number: number | null;
  error_message: string | null;
  warnings: ParseWarning[];
  updated_at: string;
}

interface BatchRecord {
  id: string;
  source_mode: string;
  total_files: number;
  succeeded_count: number;
  duplicate_count: number;
  needs_review_count: number;
  failed_count: number;
  created_at: string;
  completed_at: string | null;
}

interface StagedImportItem {
  localKey: string;
  file: File;
  relativePath: string;
  sourceMode: 'admin_files' | 'admin_folder';
  analyzing: boolean;
  preview: AnalyzedDocxClassificationPreview | null;
  draft: Required<
    Pick<
      ImportClassificationOverride,
      | 'title'
      | 'subject'
      | 'grade'
      | 'contentCategory'
      | 'periodicTerm'
      | 'chapterName'
      | 'lessonName'
      | 'durationMinutes'
    >
  > & {
    openAt: string;
    closeAt: string;
  };
}

const GRADE_OPTIONS = ['6', '7', '8', '9', '10', '11', '12', 'TS10', 'TNTHPT'];

export default function AdminBulkImportPage() {
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [autoPublish, setAutoPublish] = useState(false);
  const [enableEssay, setEnableEssay] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [catalog, setCatalog] = useState<CurriculumMap>({});
  const [stagedItems, setStagedItems] = useState<StagedImportItem[]>([]);
  const [newEntryModal, setNewEntryModal] = useState<{
    open: boolean;
    targetLocalKey: string;
    grade: string;
    chapterName: string;
    lessonName: string;
  } | null>(null);

  const [activeBatch, setActiveBatch] = useState<BatchRecord | null>(null);
  const [activeJobs, setActiveJobs] = useState<JobRecord[]>([]);
  const [recentBatches, setRecentBatches] = useState<BatchRecord[]>([]);
  const [localFolders, setLocalFolders] = useState<{
    isCloudServerless: boolean;
    inboxPath: string;
    inboxFiles: string[];
    sampleFolderFiles: string[];
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const loadHistoryAndFolderInfo = useCallback(async (batchIdToLoad?: string) => {
    const [impResp, setResp, curResp] = await Promise.all([
      fetch(
        batchIdToLoad
          ? `/api/admin/import?batchId=${encodeURIComponent(batchIdToLoad)}`
          : '/api/admin/import'
      ),
      fetch('/api/admin/settings'),
      fetch('/api/curriculum'),
    ]);

    if (curResp.ok) {
      const cData = await curResp.json();
      if (cData.catalog) setCatalog(cData.catalog);
    }

    if (setResp.ok) {
      const sData = await setResp.json();
      setLocalFolders(sData.localFolders || null);
      if (sData.settings) {
        setAutoPublish(Boolean(sData.settings.autoPublishOnCleanImport));
        setEnableEssay(Boolean(sData.settings.defaultEnableEssay));
      }
    }

    if (impResp.ok) {
      const iData = await impResp.json();
      if (batchIdToLoad && iData.batch) {
        setActiveBatch(iData.batch);
        setActiveJobs(iData.jobs || []);
      } else {
        const batches: BatchRecord[] = iData.batches || [];
        setRecentBatches(batches);
        if (batches.length > 0 && !activeBatch) {
          const latestId = batches[0].id;
          const detailResp = await fetch(`/api/admin/import?batchId=${latestId}`);
          if (detailResp.ok) {
            const dData = await detailResp.json();
            setActiveBatch(dData.batch);
            setActiveJobs(dData.jobs || []);
          }
        }
      }
    }
  }, [activeBatch]);

  useEffect(() => {
    loadHistoryAndFolderInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshBatchDetails = async (batchId: string) => {
    const [bResp, listResp] = await Promise.all([
      fetch(`/api/admin/import?batchId=${encodeURIComponent(batchId)}`),
      fetch('/api/admin/import'),
    ]);
    if (bResp.ok) {
      const bData = await bResp.json();
      setActiveBatch(bData.batch);
      setActiveJobs(bData.jobs || []);
    }
    if (listResp.ok) {
      const lData = await listResp.json();
      setRecentBatches(lData.batches || []);
    }
  };

  /**
   * Bước 1: Nhận diện tự động từng file Word được chọn, hiển thị biểu mẫu xác nhận phân loại trước khi lưu.
   */
  const stageAndAnalyzeSelectedFiles = async (
    fileList: FileList | null,
    sourceMode: 'admin_files' | 'admin_folder'
  ) => {
    if (!fileList || fileList.length === 0) return;
    setFeedbackMsg('');

    const allArray = Array.from(fileList);
    const docxFiles = allArray.filter((f) => {
      const lower = f.name.toLowerCase();
      return (lower.endsWith('.docx') || lower.endsWith('.doc')) && !f.name.startsWith('~$');
    });

    if (docxFiles.length === 0) {
      setFeedbackMsg(
        'Không tìm thấy tệp Word (.docx) nào trong lựa chọn vừa rồi (các tệp khóa tạm ~$ của Word đã được tự động bỏ qua).'
      );
      return;
    }

    const initialStaged: StagedImportItem[] = docxFiles.map((file, idx) => {
      const rel =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      return {
        localKey: `${Date.now()}_${idx}_${file.name}`,
        file,
        relativePath: rel,
        sourceMode,
        analyzing: true,
        preview: null,
        draft: {
          title: file.name.replace(/\.docx$/i, ''),
          subject: 'Toán',
          grade: '',
          contentCategory: 'unclassified',
          periodicTerm: null,
          chapterName: null,
          lessonName: null,
          durationMinutes: 60,
          openAt: '',
          closeAt: '',
        },
      };
    });

    setStagedItems(initialStaged);
    setIsAnalyzing(true);

    try {
      for (const item of initialStaged) {
        const fd = new FormData();
        fd.set('mode', 'analyze');
        fd.set('relativePath', item.relativePath);
        fd.set('file', item.file);

        const resp = await fetch('/api/admin/import', {
          method: 'POST',
          body: fd,
        }).catch(() => null);

        if (resp && resp.ok) {
          const data = (await resp.json()) as {
            previews: AnalyzedDocxClassificationPreview[];
          };
          const pv = data.previews?.[0] || null;
          if (pv) {
            setStagedItems((prev) =>
              prev.map((s) =>
                s.localKey === item.localKey
                  ? {
                      ...s,
                      analyzing: false,
                      preview: pv,
                      draft: {
                        title: pv.title || s.draft.title,
                        subject: pv.subject || 'Toán',
                        grade: pv.grade || '',
                        contentCategory: pv.contentCategory || 'unclassified',
                        periodicTerm: pv.periodicTerm || null,
                        chapterName: pv.chapterName || null,
                        lessonName: pv.lessonName || null,
                        durationMinutes: pv.durationMinutes || 60,
                        openAt: '',
                        closeAt: '',
                      },
                    }
                  : s
              )
            );
            continue;
          }
        }

        setStagedItems((prev) =>
          prev.map((s) =>
            s.localKey === item.localKey ? { ...s, analyzing: false } : s
          )
        );
      }
    } finally {
      setIsAnalyzing(false);
      if (filesInputRef.current) filesInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const updateStagedDraft = (
    localKey: string,
    patch: Partial<StagedImportItem['draft']>
  ) => {
    setStagedItems((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const nextDraft = { ...item.draft, ...patch };
        // Keep fields mutually consistent when switching grade / category / chapter
        if (patch.grade !== undefined && patch.grade !== item.draft.grade) {
          if (nextDraft.contentCategory === 'regular') {
            const validChaps = catalog[patch.grade] || [];
            if (!validChaps.some((c) => c.chapterName === nextDraft.chapterName)) {
              nextDraft.chapterName = null;
              nextDraft.lessonName = null;
            }
          }
        }
        if (patch.contentCategory === 'periodic') {
          nextDraft.chapterName = null;
          nextDraft.lessonName = null;
        } else if (patch.contentCategory === 'regular') {
          nextDraft.periodicTerm = null;
        } else if (patch.contentCategory === 'unclassified') {
          nextDraft.periodicTerm = null;
          nextDraft.chapterName = null;
          nextDraft.lessonName = null;
        }
        if (
          patch.chapterName !== undefined &&
          patch.chapterName !== item.draft.chapterName &&
          patch.lessonName === undefined
        ) {
          nextDraft.lessonName = null;
        }
        return { ...item, draft: nextDraft };
      })
    );
  };

  const handleAddCustomCurriculumEntry = async () => {
    if (!newEntryModal) return;
    if (!newEntryModal.grade || !newEntryModal.chapterName.trim()) return;

    const resp = await fetch('/api/curriculum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grade: newEntryModal.grade,
        chapterName: newEntryModal.chapterName.trim(),
        lessonName: newEntryModal.lessonName.trim() || null,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data.catalog) setCatalog(data.catalog);
      updateStagedDraft(newEntryModal.targetLocalKey, {
        grade: newEntryModal.grade,
        contentCategory: 'regular',
        chapterName: newEntryModal.chapterName.trim(),
        lessonName: newEntryModal.lessonName.trim() || null,
      });
      setNewEntryModal(null);
    }
  };

  /**
   * Bước 2: Lưu chính thức lô đề đã được giáo viên kiểm tra phân loại (Lưu Bản nháp hoặc Công khai).
   */
  const confirmAndImportStagedFiles = async (publishOnClean: boolean) => {
    if (stagedItems.length === 0) return;
    setFeedbackMsg('');
    setIsUploading(true);

    const itemsToProcess = [...stagedItems];
    const sourceMode = itemsToProcess[0]?.sourceMode || 'admin_files';

    try {
      const initResp = await fetch('/api/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init_batch',
          sourceMode,
          autoPublish: publishOnClean,
          enableEssay,
          files: itemsToProcess.map((it) => ({
            filename: it.file.name,
            relativePath: it.relativePath,
            size: it.file.size,
          })),
        }),
      });

      if (!initResp.ok) {
        const err = await initResp.json();
        setFeedbackMsg(err.error || 'Không thể khởi tạo lô nạp đề.');
        setIsUploading(false);
        return;
      }

      const initData = (await initResp.json()) as {
        batchId: string;
        jobs: Array<{ jobId: string; filename: string; relativePath: string }>;
      };

      setStagedItems([]);
      await refreshBatchDetails(initData.batchId);

      for (let i = 0; i < itemsToProcess.length; i++) {
        const item = itemsToProcess[i];
        const jobMeta = initData.jobs[i];

        setActiveJobs((prev) =>
          prev.map((j) =>
            j.id === jobMeta.jobId
              ? {
                  ...j,
                  status: 'processing',
                  progress_percent: 25,
                  step_message: 'Đang tải lên & xử lý cấu trúc đề Word, công thức, hình vẽ...',
                }
              : j
          )
        );

        const overridePayload: ImportClassificationOverride = {
          title: item.draft.title.trim(),
          subject: item.draft.subject,
          grade: item.draft.grade,
          contentCategory: item.draft.contentCategory,
          periodicTerm:
            item.draft.contentCategory === 'periodic' ? item.draft.periodicTerm : null,
          chapterName:
            item.draft.contentCategory === 'regular' ? item.draft.chapterName : null,
          lessonName:
            item.draft.contentCategory === 'regular' ? item.draft.lessonName : null,
          durationMinutes: item.draft.durationMinutes,
          openAt: item.draft.openAt ? new Date(item.draft.openAt).toISOString() : null,
          closeAt: item.draft.closeAt ? new Date(item.draft.closeAt).toISOString() : null,
        };

        const fd = new FormData();
        fd.set('batchId', initData.batchId);
        fd.set('jobId', jobMeta.jobId);
        fd.set('relativePath', jobMeta.relativePath);
        fd.set('autoPublish', String(publishOnClean));
        fd.set('enableEssay', String(enableEssay));
        fd.set('classificationOverride', JSON.stringify(overridePayload));
        fd.set('file', item.file);

        await fetch('/api/admin/import', {
          method: 'POST',
          body: fd,
        }).catch(() => null);

        await refreshBatchDetails(initData.batchId);
      }

      await fetch('/api/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'finalize_batch',
          batchId: initData.batchId,
        }),
      });

      await refreshBatchDetails(initData.batchId);
    } finally {
      setIsUploading(false);
    }
  };

  const handleScanLocalServerFolder = async (folderKind: 'CHO_NHAP' | 'MAU_DE') => {
    setFeedbackMsg('');
    setIsUploading(true);
    try {
      const resp = await fetch('/api/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan_local_folder',
          folderKind,
          autoPublish,
          enableEssay,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedbackMsg(data.error || 'Không quét được thư mục.');
        return;
      }
      if (!data.batchId) {
        setFeedbackMsg(data.message || 'Thư mục hiện chưa có file .docx mới.');
        return;
      }
      await refreshBatchDetails(data.batchId);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Nạp đề Word (.docx) & Tự động Phân loại
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tự động nhận diện Khối, Chương/Bài hoặc Kỳ kiểm tra (GKI, CKI, GKII, CKII), công thức MathType/Equation, hình vẽ và đáp án. Giáo viên kiểm tra & chỉnh sửa phân loại trước khi lưu.
          </p>
        </div>

        {/* Upload Picker Section */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Cài đặt chế độ cho lô đề sắp nạp:</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={!enableEssay}
                onChange={(e) => setEnableEssay(!e.target.checked)}
                className="mt-1 w-4 h-4 accent-teal-600 shrink-0"
              />
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Tập trung cho học sinh thi 3 loại Trắc nghiệm (Khuyên dùng)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chấm tự động 100% cho Phần I (ABCD), Phần II (Đúng/Sai lũy tiến) và Phần III (Trả lời ngắn). Phần Tự luận (nếu có) vẫn được lưu nguyên vẹn.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={autoPublish}
                onChange={(e) => setAutoPublish(e.target.checked)}
                className="mt-1 w-4 h-4 accent-teal-600 shrink-0"
              />
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Mặc định công khai đề sạch khi quét thư mục tự động
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đề có thiếu hình, thiếu đáp án hoặc công thức cần kiểm tra luôn được giữ ở trạng thái <strong>Chờ giáo viên kiểm tra</strong>, không bao giờ tự công khai âm thầm.
                </p>
              </div>
            </label>
          </div>

          {/* Upload Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <input
                ref={filesInputRef}
                type="file"
                accept=".docx"
                multiple
                onChange={(e) => stageAndAnalyzeSelectedFiles(e.target.files, 'admin_files')}
                className="sr-only"
                id="multi-files-picker"
              />
              <label
                htmlFor="multi-files-picker"
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-400 bg-teal-50/50 p-5 sm:p-6 text-center transition-colors ${
                  isUploading || isAnalyzing
                    ? 'opacity-60 pointer-events-none'
                    : 'cursor-pointer hover:bg-teal-50 hover:border-teal-600'
                }`}
              >
                <FileUp className="w-8 h-8 text-teal-700" />
                <span className="text-base font-bold text-teal-950">Chọn nhiều file Word (.docx)</span>
                <span className="text-xs text-slate-600">
                  Tự động đọc thông tin & cho phép xác nhận phân loại trước khi lưu
                </span>
              </label>
            </div>

            <div>
              <input
                ref={folderInputRef}
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                onChange={(e) => stageAndAnalyzeSelectedFiles(e.target.files, 'admin_folder')}
                className="sr-only"
                id="folder-picker"
              />
              <label
                htmlFor="folder-picker"
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-5 sm:p-6 text-center transition-colors ${
                  isUploading || isAnalyzing
                    ? 'opacity-60 pointer-events-none'
                    : 'cursor-pointer hover:bg-slate-100 hover:border-slate-500'
                }`}
              >
                <FolderOpen className="w-8 h-8 text-slate-700" />
                <span className="text-base font-bold text-slate-900">Chọn cả thư mục chứa đề</span>
                <span className="text-xs text-slate-600">
                  Quét toàn bộ file <code>.docx</code> trong thư mục và phân loại riêng từng đề
                </span>
              </label>
            </div>
          </div>

          {/* Local Folder Quick-Scan & Desktop Sync Explanation */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <strong>Đồng bộ tự động từ máy tính:</strong> Để tự theo dõi thư mục{' '}
                <code>NGAN_HANG_DE/CHO_NHAP</code> liên tục và đẩy lên Vercel, thầy chạy{' '}
                <code>sync_folder.cmd</code> (hoặc <code>chuan_hoa_va_nap.cmd</code> cho thư mục{' '}
                <code>1. De</code>).
              </div>

              {localFolders && !localFolders.isCloudServerless ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isUploading || isAnalyzing}
                    onClick={() => handleScanLocalServerFolder('CHO_NHAP')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    Quét NGAN_HANG_DE/CHO_NHAP ({localFolders.inboxFiles.length} file)
                  </button>
                  {localFolders.sampleFolderFiles.length > 0 ? (
                    <button
                      type="button"
                      disabled={isUploading || isAnalyzing}
                      onClick={() => handleScanLocalServerFolder('MAU_DE')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-teal-600 bg-white px-3.5 py-2 text-xs font-bold text-teal-800 hover:bg-teal-50 cursor-pointer"
                    >
                      <HardDriveDownload className="w-3.5 h-3.5" />
                      Nạp từ thư mục &ldquo;Mau de&rdquo; ({localFolders.sampleFolderFiles.length} file)
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {feedbackMsg ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 font-medium"
            >
              {feedbackMsg}
            </div>
          ) : null}
        </section>

        {/* STEP 1: Pre-Save Auto-Classification Confirmation Form */}
        {stagedItems.length > 0 ? (
          <section className="rounded-2xl border-2 border-teal-500 bg-white p-4 sm:p-5 shadow-md space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-900">
                  Bước xác nhận phân loại ({stagedItems.length} file Word)
                </span>
                <h2 className="text-lg font-bold text-slate-900 mt-1.5">
                  Kiểm tra & Chỉnh sửa phân loại trước khi lưu vào Ngân hàng đề
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Hệ thống đã tự động đọc tên file, tiêu đề, khối, chương/bài, kỳ kiểm tra, số câu, công thức và hình vẽ. Những mục không rõ được giữ ở <strong>Chưa phân loại</strong> để thầy chọn chính xác từ danh mục thống nhất.
                </p>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setStagedItems([])}
                className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Hủy lô đã chọn
              </button>
            </div>

            <div className="space-y-4">
              {stagedItems.map((item, idx) => {
                const pv = item.preview;
                const gradeChapters = item.draft.grade ? catalog[item.draft.grade] || [] : [];
                const selectedChapObj = gradeChapters.find(
                  (c) => c.chapterName === item.draft.chapterName
                );
                const availableLessons = selectedChapObj?.lessons || [];

                return (
                  <div
                    key={item.localKey}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5"
                  >
                    {/* Header Row: File Source, Version Status, Stats */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-800 text-white text-xs font-bold">
                          {idx + 1}
                        </span>
                        <span className="font-bold text-sm text-slate-900 break-all">
                          {item.relativePath}
                        </span>
                        <span className="text-xs text-slate-500">
                          ({Math.max(1, Math.round(item.file.size / 1024))} KB)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.analyzing ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-900">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Đang nhận diện đề...
                          </span>
                        ) : pv?.parseError ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-900">
                            <XCircle className="w-3.5 h-3.5" />
                            Lỗi đọc file Word
                          </span>
                        ) : pv?.duplicateOf ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-900">
                            <CopyCheck className="w-3.5 h-3.5" />
                            Trùng 100% với {pv.duplicateOf.examCode} (v{pv.duplicateOf.versionNumber})
                          </span>
                        ) : pv?.existingExamVersionNext ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-900">
                            Cập nhật Mã đề {pv.examCode} → Phiên bản v{pv.existingExamVersionNext.nextVersionNumber}
                          </span>
                        ) : pv ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900">
                            Đề mới ({pv.examCode}) • Phiên bản v1
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {pv?.parseError ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                        <strong>Không thể phân tích tệp này:</strong> {pv.parseError}
                      </div>
                    ) : null}

                    {/* Detected Content Summary Badges */}
                    {pv && !pv.parseError ? (
                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                          Môn: <strong>{item.draft.subject}</strong>
                        </span>
                        <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                          Số phần: <strong>{pv.sectionCount}</strong> • Tổng câu:{' '}
                          <strong>{pv.questionCount}</strong>
                          {pv.hasEssay ? ` (Trắc nghiệm: ${pv.objectiveQuestionCount})` : ''}
                        </span>
                        <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                          Thang điểm:{' '}
                          <strong>
                            {enableEssay ? pv.totalPoints : pv.objectivePoints} điểm
                          </strong>
                        </span>
                        <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                          Đáp án: <strong>{pv.answeredQuestionCount}/{pv.questionCount} câu</strong>
                          {pv.rubricQuestionCount > 0 ? ` • Có lời giải (${pv.rubricQuestionCount})` : ''}
                        </span>
                        <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                          Công thức Toán: <strong>{pv.formulaCount}</strong>
                        </span>
                        <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                          Hình vẽ: <strong>{pv.figureCount}</strong>
                          {pv.tableCount > 0 ? ` • Bảng: ${pv.tableCount}` : ''}
                        </span>
                      </div>
                    ) : null}

                    {/* Editable Classification Fields from Unified Catalog */}
                    {!pv?.parseError && !pv?.duplicateOf ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Tên đề hiển thị cho học sinh
                          </label>
                          <input
                            type="text"
                            value={item.draft.title}
                            onChange={(e) =>
                              updateStagedDraft(item.localKey, { title: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Khối lớp
                          </label>
                          <select
                            value={item.draft.grade}
                            onChange={(e) =>
                              updateStagedDraft(item.localKey, { grade: e.target.value })
                            }
                            className={`w-full rounded-xl border px-3 py-2 text-sm font-semibold focus:border-teal-600 focus:outline-none ${
                              !item.draft.grade
                                ? 'border-amber-400 bg-amber-50 text-amber-950'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          >
                            <option value="">— Chưa phân loại khối —</option>
                            {GRADE_OPTIONS.map((g) => (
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
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Thời gian làm bài (phút)
                          </label>
                          <input
                            type="number"
                            min={5}
                            max={300}
                            value={item.draft.durationMinutes}
                            onChange={(e) =>
                              updateStagedDraft(item.localKey, {
                                durationMinutes: Number(e.target.value) || 45,
                              })
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Loại nội dung
                          </label>
                          <select
                            value={item.draft.contentCategory}
                            onChange={(e) =>
                              updateStagedDraft(item.localKey, {
                                contentCategory: e.target.value as ContentCategory,
                              })
                            }
                            className={`w-full rounded-xl border px-3 py-2 text-sm font-semibold focus:border-teal-600 focus:outline-none ${
                              item.draft.contentCategory === 'unclassified'
                                ? 'border-amber-400 bg-amber-50 text-amber-950'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          >
                            <option value="unclassified">— Chưa phân loại —</option>
                            <option value="regular">Ôn tập thường xuyên (Theo Chương/Bài)</option>
                            <option value="periodic">Kiểm tra định kỳ (GKI / CKI / GKII / CKII)</option>
                          </select>
                        </div>

                        {item.draft.contentCategory === 'periodic' ? (
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Kỳ kiểm tra định kỳ
                            </label>
                            <select
                              value={item.draft.periodicTerm || ''}
                              onChange={(e) =>
                                updateStagedDraft(item.localKey, {
                                  periodicTerm: (e.target.value || null) as PeriodicTerm | null,
                                })
                              }
                              className={`w-full rounded-xl border px-3 py-2 text-sm font-semibold focus:border-teal-600 focus:outline-none ${
                                !item.draft.periodicTerm
                                  ? 'border-amber-400 bg-amber-50 text-amber-950'
                                  : 'border-slate-300 bg-white text-slate-900'
                              }`}
                            >
                              <option value="">— Chọn kỳ kiểm tra —</option>
                              {(Object.keys(PERIODIC_TERM_LABELS) as PeriodicTerm[]).map(
                                (term) => (
                                  <option key={term} value={term}>
                                    {PERIODIC_TERM_LABELS[term]}
                                  </option>
                                )
                              )}
                            </select>
                          </div>
                        ) : item.draft.contentCategory === 'regular' ? (
                          <>
                            <div className="sm:col-span-2 lg:col-span-1">
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-bold text-slate-700">
                                  Chương (Danh mục thống nhất)
                                </label>
                                {item.draft.grade ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNewEntryModal({
                                        open: true,
                                        targetLocalKey: item.localKey,
                                        grade: item.draft.grade,
                                        chapterName: item.draft.chapterName || '',
                                        lessonName: '',
                                      })
                                    }
                                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-teal-700 hover:underline cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                    Thêm mục
                                  </button>
                                ) : null}
                              </div>
                              <select
                                value={item.draft.chapterName || ''}
                                disabled={!item.draft.grade}
                                onChange={(e) =>
                                  updateStagedDraft(item.localKey, {
                                    chapterName: e.target.value || null,
                                  })
                                }
                                className={`w-full rounded-xl border px-3 py-2 text-sm focus:border-teal-600 focus:outline-none ${
                                  !item.draft.chapterName
                                    ? 'border-amber-400 bg-amber-50 text-amber-950'
                                    : 'border-slate-300 bg-white text-slate-900'
                                }`}
                              >
                                <option value="">
                                  {item.draft.grade
                                    ? '— Chọn chương —'
                                    : '— Chọn khối lớp trước —'}
                                </option>
                                {gradeChapters.map((c) => (
                                  <option key={c.chapterName} value={c.chapterName}>
                                    {c.chapterName}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Bài học trong chương
                              </label>
                              <select
                                value={item.draft.lessonName || ''}
                                disabled={!item.draft.chapterName}
                                onChange={(e) =>
                                  updateStagedDraft(item.localKey, {
                                    lessonName: e.target.value || null,
                                  })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                              >
                                <option value="">
                                  {item.draft.chapterName
                                    ? '— Toàn chương / Chưa gắn bài cụ thể —'
                                    : '— Chọn chương trước —'}
                                </option>
                                {availableLessons.map((l) => (
                                  <option key={l.lessonName} value={l.lessonName}>
                                    {l.lessonName}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        ) : (
                          <div className="sm:col-span-3 flex items-end">
                            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 w-full">
                              Đề này đang ở trạng thái <strong>Chưa phân loại</strong>. Thầy có thể chọn <strong>Ôn tập thường xuyên</strong> hoặc <strong>Kiểm tra định kỳ</strong> ngay tại đây, hoặc lưu nháp rồi phân loại sau.
                            </p>
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* Parse Warnings Preview */}
                    {pv?.warnings && pv.warnings.length > 0 ? (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                          Phát hiện {pv.warnings.length} điểm cần giáo viên kiểm tra (đề sẽ tự giữ ở trạng thái &ldquo;Chờ giáo viên kiểm tra&rdquo;, không tự công khai âm thầm):
                        </div>
                        <ul className="list-disc pl-5 space-y-0.5">
                          {pv.warnings.map((w, wIdx) => (
                            <li key={wIdx}>{w.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Action Buttons: Save Draft vs Publish */}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={isAnalyzing || isUploading}
                onClick={() => confirmAndImportStagedFiles(false)}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-slate-800 bg-white px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Lưu Bản nháp ({stagedItems.length} tệp)
              </button>
              <button
                type="button"
                disabled={isAnalyzing || isUploading}
                onClick={() => confirmAndImportStagedFiles(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <Send className="w-4 h-4" />
                Lưu & Công khai đề hợp lệ ({stagedItems.length} tệp)
              </button>
            </div>
          </section>
        ) : null}

        {/* Active Batch Report & Per-File Progress */}
        {activeBatch ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Tiến độ & Báo cáo lô nạp đề ({activeJobs.length} tệp)
                </h2>
                <p className="text-xs text-slate-500">
                  Bắt đầu lúc {new Date(activeBatch.created_at).toLocaleString('vi-VN')} • Thầy có
                  thể rời trang và quay lại xem bất cứ lúc nào.
                </p>
              </div>
              <button
                type="button"
                onClick={() => refreshBatchDetails(activeBatch.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Làm mới trạng thái
              </button>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="text-xs font-semibold text-emerald-800">Thành công sạch</div>
                <div className="text-2xl font-extrabold text-emerald-900 mt-0.5">
                  {activeJobs.filter((j) => j.status === 'success').length}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="text-xs font-semibold text-amber-900">Chờ giáo viên kiểm tra</div>
                <div className="text-2xl font-extrabold text-amber-950 mt-0.5">
                  {activeJobs.filter((j) => j.status === 'needs_review').length}
                </div>
              </div>
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
                <div className="text-xs font-semibold text-sky-900">File trùng (Bỏ qua an toàn)</div>
                <div className="text-2xl font-extrabold text-sky-950 mt-0.5">
                  {activeJobs.filter((j) => j.status === 'duplicate').length}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                <div className="text-xs font-semibold text-rose-900">Lỗi xử lý</div>
                <div className="text-2xl font-extrabold text-rose-950 mt-0.5">
                  {activeJobs.filter((j) => j.status === 'failed').length}
                </div>
              </div>
            </div>

            {/* Per-File Job List */}
            <div className="space-y-3">
              {activeJobs.map((job) => {
                const statusBadge =
                  job.status === 'queued'
                    ? { label: 'Đang tải lên', cls: 'bg-slate-200 text-slate-800' }
                    : job.status === 'processing'
                    ? { label: 'Đang xử lý', cls: 'bg-sky-100 text-sky-900' }
                    : job.status === 'needs_review'
                    ? { label: 'Chờ giáo viên kiểm tra', cls: 'bg-amber-100 text-amber-900' }
                    : job.status === 'duplicate'
                    ? { label: 'File trùng', cls: 'bg-sky-100 text-sky-900' }
                    : job.status === 'failed'
                    ? { label: 'Lỗi xử lý', cls: 'bg-rose-100 text-rose-900' }
                    : { label: 'Đã lưu vào ngân hàng', cls: 'bg-emerald-100 text-emerald-900' };

                return (
                  <div
                    key={job.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {job.status === 'processing' || job.status === 'queued' ? (
                          <Loader2 className="w-4 h-4 text-teal-600 animate-spin shrink-0" />
                        ) : job.status === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : job.status === 'needs_review' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        ) : job.status === 'duplicate' ? (
                          <CopyCheck className="w-4 h-4 text-sky-600 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span className="font-bold text-sm text-slate-900 break-all">
                          {job.relative_path || job.filename}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                        {job.version_number ? (
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-mono font-bold text-slate-800">
                            v{job.version_number}
                          </span>
                        ) : null}
                      </div>

                      {job.exam_id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/exams/${job.exam_id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Xem trước, Sửa & Công khai
                          </Link>
                        </div>
                      ) : null}
                    </div>

                    {/* Individual File Progress Bar */}
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          job.status === 'failed'
                            ? 'bg-rose-500'
                            : job.status === 'needs_review'
                            ? 'bg-amber-500'
                            : job.status === 'duplicate'
                            ? 'bg-sky-500'
                            : 'bg-teal-600'
                        }`}
                        style={{ width: `${Math.max(5, job.progress_percent || 0)}%` }}
                      />
                    </div>

                    <p className="text-xs text-slate-600">{job.step_message}</p>

                    {job.error_message ? (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
                        <strong>Nguyên nhân lỗi:</strong> {job.error_message}
                      </div>
                    ) : null}

                    {job.warnings && job.warnings.length > 0 ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950 space-y-1">
                        <strong>Các điểm cần giáo viên kiểm tra trước khi công khai:</strong>
                        <ul className="list-disc pl-4 space-y-0.5">
                          {job.warnings.map((w, wIdx) => (
                            <li key={wIdx}>{w.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Recent Batch History */}
        {recentBatches.length > 1 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">Lịch sử các lô nạp đề gần đây</h2>
            <div className="divide-y divide-slate-100">
              {recentBatches.map((b) => (
                <div
                  key={b.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <span className="font-semibold text-slate-800">
                      {new Date(b.created_at).toLocaleString('vi-VN')}
                    </span>
                    <span className="text-xs text-slate-500 ml-2">
                      ({b.total_files} file • Thành công: {b.succeeded_count} • Cần kiểm tra:{' '}
                      {b.needs_review_count} • Trùng: {b.duplicate_count} • Lỗi: {b.failed_count})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadHistoryAndFolderInfo(b.id)}
                    className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Xem chi tiết lô này
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Add New Chapter/Lesson to Unified Catalog Modal */}
      {newEntryModal?.open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-teal-700" />
              <h3 className="text-base font-bold text-slate-900">
                Thêm Chương / Bài vào Danh mục thống nhất (Toán {newEntryModal.grade})
              </h3>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên Chương (ví dụ: Chương 1. Tập hợp các số tự nhiên)
                </label>
                <input
                  type="text"
                  value={newEntryModal.chapterName}
                  onChange={(e) =>
                    setNewEntryModal({ ...newEntryModal, chapterName: e.target.value })
                  }
                  placeholder="Chương ..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên Bài học (tuỳ chọn, ví dụ: Bài 1. Tập hợp)
                </label>
                <input
                  type="text"
                  value={newEntryModal.lessonName}
                  onChange={(e) =>
                    setNewEntryModal({ ...newEntryModal, lessonName: e.target.value })
                  }
                  placeholder="Bài ..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewEntryModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleAddCustomCurriculumEntry}
                className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                Lưu vào Danh mục & Chọn
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
