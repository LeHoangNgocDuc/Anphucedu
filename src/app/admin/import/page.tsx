'use client';

import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  Eye,
  FileUp,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import type { ParseWarning } from '@/lib/types';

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

export default function AdminBulkImportPage() {
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [autoPublish, setAutoPublish] = useState(false);
  const [enableEssay, setEnableEssay] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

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
    const [impResp, setResp] = await Promise.all([
      fetch(
        batchIdToLoad
          ? `/api/admin/import?batchId=${encodeURIComponent(batchIdToLoad)}`
          : '/api/admin/import'
      ),
      fetch('/api/admin/settings'),
    ]);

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

  const processSelectedFiles = async (
    fileList: FileList | null,
    sourceMode: 'admin_files' | 'admin_folder'
  ) => {
    if (!fileList || fileList.length === 0) return;
    setFeedbackMsg('');

    // Filter .docx files (or explicitly report non-docx / ~$ temp files if inside selection)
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

    setIsUploading(true);
    try {
      // 1. Initialize batch & precreate per-file queued jobs in DB
      const initResp = await fetch('/api/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init_batch',
          sourceMode,
          autoPublish,
          enableEssay,
          files: docxFiles.map((f) => ({
            filename: f.name,
            relativePath:
              (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
            size: f.size,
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

      await refreshBatchDetails(initData.batchId);

      // 2. Process each file as its own independent job so 1 error never stops the batch
      //    and live per-file progress updates appear immediately!
      for (let i = 0; i < docxFiles.length; i++) {
        const file = docxFiles[i];
        const jobMeta = initData.jobs[i];

        // Optimistically show processing state in UI while server parses
        setActiveJobs((prev) =>
          prev.map((j) =>
            j.id === jobMeta.jobId
              ? {
                  ...j,
                  status: 'processing',
                  progress_percent: 30,
                  step_message: 'Đang tải lên và tách công thức Toán, hình vẽ...',
                }
              : j
          )
        );

        const fd = new FormData();
        fd.set('batchId', initData.batchId);
        fd.set('jobId', jobMeta.jobId);
        fd.set('relativePath', jobMeta.relativePath);
        fd.set('autoPublish', String(autoPublish));
        fd.set('enableEssay', String(enableEssay));
        fd.set('file', file);

        await fetch('/api/admin/import', {
          method: 'POST',
          body: fd,
        }).catch(() => null);

        await refreshBatchDetails(initData.batchId);
      }

      // 3. Finalize batch summary counts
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
      if (filesInputRef.current) filesInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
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
          <h1 className="text-2xl font-bold text-slate-900">
            Nạp đề Word (.docx) hàng loạt & Đồng bộ Thư mục
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Hệ thống đọc trực tiếp cấu trúc file Word chuẩn hóa, giữ nguyên công thức MathType / Equation, bảng biểu và hình vẽ nhúng; không tự ý sửa chữ hay đổi số liệu của giáo viên.
          </p>
        </div>

        {/* Import Options */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Cài đặt chế độ cho lô đề sắp nạp:</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={!enableEssay}
                onChange={(e) => setEnableEssay(!e.target.checked)}
                className="mt-1 w-4 h-4 accent-teal-600"
              />
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Tập trung cho học sinh thi 3 loại Trắc nghiệm (Khuyên dùng)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chấm tự động 100% cho Phần I (ABCD), Phần II (Đúng/Sai lũy tiến) và Phần III (Trả lời ngắn). Nội dung Phần Tự luận (nếu có trong file Word) vẫn được lưu nguyên vẹn để giáo viên bật khi cần.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={autoPublish}
                onChange={(e) => setAutoPublish(e.target.checked)}
                className="mt-1 w-4 h-4 accent-teal-600"
              />
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Tự công khai ngay sau khi nhập thành công
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chỉ tự động công khai khi đề đọc đủ câu hỏi, công thức, hình vẽ và đáp án. Nếu thiếu hình hoặc có cảnh báo, hệ thống tự chuyển sang trạng thái <strong>Cần kiểm tra</strong> để bảo đảm an toàn.
                </p>
              </div>
            </label>
          </div>

          {/* Upload Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <input
                ref={filesInputRef}
                type="file"
                accept=".docx"
                multiple
                onChange={(e) => processSelectedFiles(e.target.files, 'admin_files')}
                className="sr-only"
                id="multi-files-picker"
              />
              <label
                htmlFor="multi-files-picker"
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-400 bg-teal-50/50 p-6 text-center transition-colors ${
                  isUploading
                    ? 'opacity-60 pointer-events-none'
                    : 'cursor-pointer hover:bg-teal-50 hover:border-teal-600'
                }`}
              >
                <FileUp className="w-8 h-8 text-teal-700" />
                <span className="text-base font-bold text-teal-950">Chọn nhiều file Word (.docx)</span>
                <span className="text-xs text-slate-600">
                  Chọn cùng lúc 1 hoặc hàng chục file đề chuẩn hóa từ máy tính
                </span>
              </label>
            </div>

            <div>
              <input
                ref={folderInputRef}
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                onChange={(e) => processSelectedFiles(e.target.files, 'admin_folder')}
                className="sr-only"
                id="folder-picker"
              />
              <label
                htmlFor="folder-picker"
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center transition-colors ${
                  isUploading
                    ? 'opacity-60 pointer-events-none'
                    : 'cursor-pointer hover:bg-slate-100 hover:border-slate-500'
                }`}
              >
                <FolderOpen className="w-8 h-8 text-slate-700" />
                <span className="text-base font-bold text-slate-900">Chọn cả thư mục chứa đề</span>
                <span className="text-xs text-slate-600">
                  Tự động quét toàn bộ file <code>.docx</code> bên trong thư mục giáo viên chọn
                </span>
              </label>
            </div>
          </div>

          {/* Local Folder Quick-Scan & Desktop Sync Explanation */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <strong>Chế độ thư mục chờ nhập tự động:</strong> Hai nút trên là nạp chủ động theo thao tác trên trình duyệt. Để máy tính tự theo dõi thư mục{' '}
                <code>NGAN_HANG_DE/CHO_NHAP</code> liên tục và đẩy tự động lên website (kể cả khi website chạy trên Vercel), thầy chạy tệp{' '}
                <code>sync_folder.cmd</code> (chương trình <code>tools/sync_folder.py</code>).
              </div>

              {localFolders && !localFolders.isCloudServerless ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => handleScanLocalServerFolder('CHO_NHAP')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    Quét NGAN_HANG_DE/CHO_NHAP ({localFolders.inboxFiles.length} file)
                  </button>
                  {localFolders.sampleFolderFiles.length > 0 ? (
                    <button
                      type="button"
                      disabled={isUploading}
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

        {/* Active Batch Report & Per-File Progress */}
        {activeBatch ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-5">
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
                <div className="text-xs font-semibold text-amber-900">Đã nhập — Cần kiểm tra</div>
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
                <div className="text-xs font-semibold text-rose-900">File lỗi</div>
                <div className="text-2xl font-extrabold text-rose-950 mt-0.5">
                  {activeJobs.filter((j) => j.status === 'failed').length}
                </div>
              </div>
            </div>

            {/* Per-File Job List */}
            <div className="space-y-3">
              {activeJobs.map((job) => {
                return (
                  <div
                    key={job.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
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
                        <span className="font-bold text-sm text-slate-900 truncate">
                          {job.relative_path || job.filename}
                        </span>
                        {job.version_number ? (
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-mono font-bold text-slate-800">
                            v{job.version_number}
                          </span>
                        ) : null}
                      </div>

                      {job.exam_id ? (
                        <Link
                          href={`/admin/exams/${job.exam_id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem trước & Duyệt đề
                        </Link>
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
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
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
    </AdminShell>
  );
}
