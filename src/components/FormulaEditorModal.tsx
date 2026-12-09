'use client';

import katex from 'katex';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ContentBlock } from '@/lib/types';

export type FormulaContentBlock = Extract<ContentBlock, { type: 'formula' }>;

const MATH_SYMBOL_PRESETS: Array<{ label: string; title: string; snippet: string }> = [
  { label: 'a/b', title: 'Phân số', snippet: '\\dfrac{a}{b}' },
  { label: '√x', title: 'Căn bậc hai', snippet: '\\sqrt{x}' },
  { label: 'ⁿ√x', title: 'Căn bậc n', snippet: '\\sqrt[3]{x}' },
  { label: 'xⁿ', title: 'Số mũ', snippet: 'x^{2}' },
  { label: 'xₙ', title: 'Chỉ số dưới', snippet: 'x_{1}' },
  { label: '( )', title: 'Ngoặc co giãn', snippet: '\\left( x \\right)' },
  { label: '|x|', title: 'Giá trị tuyệt đối', snippet: '\\left| x \\right|' },
  { label: '∠ABC', title: 'Ký hiệu góc', snippet: '\\widehat{ABC}' },
  { label: '90°', title: 'Độ', snippet: '90^{\\circ}' },
  { label: '∥', title: 'Song song', snippet: ' \\parallel ' },
  { label: '⊥', title: 'Vuông góc', snippet: ' \\perp ' },
  { label: '△ABC', title: 'Tam giác', snippet: '\\triangle ABC' },
  { label: '{ hệ', title: 'Hệ phương trình', snippet: '\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}' },
  { label: '≤', title: 'Nhỏ hơn hoặc bằng', snippet: ' \\le ' },
  { label: '≥', title: 'Lớn hơn hoặc bằng', snippet: ' \\ge ' },
  { label: '≠', title: 'Khác', snippet: ' \\neq ' },
  { label: '≈', title: 'Xấp xỉ', snippet: ' \\approx ' },
  { label: '±', title: 'Cộng trừ', snippet: ' \\pm ' },
  { label: '·', title: 'Nhân chấm', snippet: ' \\cdot ' },
  { label: '×', title: 'Dấu nhân', snippet: ' \\times ' },
  { label: '÷', title: 'Dấu chia', snippet: ' \\div ' },
  { label: '∈', title: 'Thuộc', snippet: ' \\in ' },
  { label: '∉', title: 'Không thuộc', snippet: ' \\notin ' },
  { label: '⊂', title: 'Tập con', snippet: ' \\subset ' },
  { label: 'ℕ', title: 'Tập số tự nhiên', snippet: '\\mathbb{N}' },
  { label: 'ℕ*', title: 'Tập N sao', snippet: '\\mathbb{N}^{*}' },
  { label: 'ℤ', title: 'Tập số nguyên', snippet: '\\mathbb{Z}' },
  { label: 'ℚ', title: 'Tập số hữu tỉ', snippet: '\\mathbb{Q}' },
  { label: 'ℝ', title: 'Tập số thực', snippet: '\\mathbb{R}' },
  { label: '⇒', title: 'Suy ra', snippet: ' \\Rightarrow ' },
  { label: '⇔', title: 'Tương đương', snippet: ' \\Leftrightarrow ' },
  { label: 'π', title: 'Số Pi', snippet: '\\pi' },
];

export function FormulaEditorModal({
  open,
  initialBlock,
  examVersionId,
  isCreatingNew = false,
  onSave,
  onDelete,
  onClose,
}: {
  open: boolean;
  initialBlock: FormulaContentBlock | null;
  examVersionId?: string | null;
  isCreatingNew?: boolean;
  onSave: (updated: FormulaContentBlock) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isOriginalImageOnly = Boolean(
    initialBlock && !initialBlock.latex && initialBlock.assetId
  );

  const [editMode, setEditMode] = useState<'latex' | 'image'>('latex');
  const [latexInput, setLatexInput] = useState('');
  const [displayMode, setDisplayMode] = useState(false);
  const [replacementAssetId, setReplacementAssetId] = useState<string | undefined>(undefined);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  useEffect(() => {
    if (!open) {
      if (dialogRef.current?.open) dialogRef.current.close();
      return;
    }

    const blk = initialBlock || { type: 'formula', latex: '' };
    setLatexInput(blk.latex || '');
    setDisplayMode(Boolean(blk.displayMode));
    setReplacementAssetId(blk.assetId);
    setEditMode(!blk.latex && blk.assetId ? 'latex' : 'latex');
    setUploadErr('');

    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  }, [open, initialBlock]);

  const katexPreview = useMemo(() => {
    const trimmed = latexInput.trim();
    if (!trimmed) return { html: '', error: '' };
    try {
      const html = katex.renderToString(trimmed, {
        throwOnError: true,
        displayMode,
        strict: false,
        trust: false,
      });
      return { html, error: '' };
    } catch (err) {
      const fallbackHtml = katex.renderToString(trimmed, {
        throwOnError: false,
        displayMode,
        strict: false,
        trust: false,
      });
      return {
        html: fallbackHtml,
        error:
          err instanceof Error
            ? `Cú pháp công thức chưa hoàn chỉnh: ${err.message}`
            : 'Cú pháp công thức chưa hợp lệ.',
      };
    }
  }, [latexInput, displayMode]);

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setLatexInput((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? latexInput.length;
    const end = el.selectionEnd ?? latexInput.length;
    const next = latexInput.slice(0, start) + snippet + latexInput.slice(end);
    setLatexInput(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleUploadFormulaImage = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadErr('');
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.set('file', files[0]);
      fd.set('assetKind', 'formula_image');
      if (examVersionId) fd.set('examVersionId', examVersionId);

      const resp = await fetch('/api/admin/assets', {
        method: 'POST',
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok) {
        setUploadErr(data.error || 'Không tải được ảnh công thức.');
        return;
      }
      setReplacementAssetId(data.assetId);
      setEditMode('image');
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirm = () => {
    if (editMode === 'latex') {
      const cleaned = latexInput.trim();
      if (!cleaned) {
        setUploadErr('Vui lòng nhập nội dung công thức hoặc chuyển sang tải ảnh công thức.');
        return;
      }
      onSave({
        type: 'formula',
        latex: cleaned,
        displayMode,
        needsReview: false,
      });
    } else {
      if (!replacementAssetId) {
        setUploadErr('Vui lòng tải ảnh công thức thay thế.');
        return;
      }
      onSave({
        type: 'formula',
        latex: '',
        assetId: replacementAssetId,
        displayMode,
        needsReview: false,
      });
    }
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="formula-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[96vw] max-w-3xl max-h-[94dvh] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
        <h2 id="formula-editor-title" className="text-base sm:text-lg font-bold text-slate-900">
          {isCreatingNew
            ? 'Chèn công thức Toán mới'
            : 'Sửa công thức MathType / Equation'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
          Hủy sửa
        </button>
      </div>

      <div className="p-5 space-y-4 overflow-y-auto max-h-[calc(94dvh-130px)]">
        {/* Zoomed Current Formula View */}
        {!isCreatingNew && initialBlock ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
            <div className="text-xs font-bold text-slate-600 uppercase tracking-wide">
              Công thức hiện tại (phóng lớn để đối chiếu):
            </div>
            <div className="rounded-lg bg-white border border-slate-200 p-4 flex items-center justify-center min-h-[64px] overflow-x-auto">
              {initialBlock.latex ? (
                <div
                  className="text-2xl"
                  dangerouslySetInnerHTML={{
                    __html: katex.renderToString(initialBlock.latex, {
                      throwOnError: false,
                      displayMode: Boolean(initialBlock.displayMode),
                      strict: false,
                    }),
                  }}
                />
              ) : initialBlock.assetId ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={`/api/assets/${initialBlock.assetId}`}
                  alt="Ảnh công thức gốc trích từ MathType"
                  className="max-h-24 w-auto object-contain scale-125"
                />
              ) : (
                <span className="text-sm text-amber-800">
                  {initialBlock.fallbackText || '[Công thức cần nhập lại]'}
                </span>
              )}
            </div>
          </div>
        ) : null}

        {/* Honest notice when original formula is an image-only MathType fallback */}
        {isOriginalImageOnly ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Công thức gốc đang là ảnh trích từ MathType:</strong> Hệ thống không giả sửa từng ký hiệu bên trong tệp ảnh. Thầy vui lòng chọn một trong hai cách chính xác dưới đây:{' '}
              <strong>1) Nhập lại công thức Toán chuẩn</strong> (hiển thị sắc nét mọi màn hình) hoặc{' '}
              <strong>2) Thay bằng ảnh công thức mới</strong>.
            </div>
          </div>
        ) : null}

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setEditMode('latex')}
            className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-bold text-left transition-colors cursor-pointer ${
              editMode === 'latex'
                ? 'border-teal-600 bg-teal-50 text-teal-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            1. {isOriginalImageOnly ? 'Nhập lại công thức Toán (LaTeX / Ký hiệu)' : 'Sửa bằng trình nhập công thức / LaTeX'}
          </button>
          <button
            type="button"
            onClick={() => setEditMode('image')}
            className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-bold text-left transition-colors cursor-pointer ${
              editMode === 'image'
                ? 'border-teal-600 bg-teal-50 text-teal-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            2. Thay công thức bằng ảnh công thức mới
          </button>
        </div>

        {editMode === 'latex' ? (
          <div className="space-y-3.5">
            {/* Quick Math Symbol Toolbar */}
            <div>
              <div className="text-xs font-bold text-slate-700 mb-1.5">
                Bảng chèn nhanh ký hiệu Toán phổ thông (bấm để chèn vào vị trí con trỏ):
              </div>
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                {MATH_SYMBOL_PRESETS.map((sym) => (
                  <button
                    key={sym.title}
                    type="button"
                    title={`${sym.title}: ${sym.snippet}`}
                    onClick={() => insertSnippet(sym.snippet)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:border-teal-600 hover:bg-teal-50 cursor-pointer"
                  >
                    {sym.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label htmlFor="latex-box" className="text-xs font-bold text-slate-700">
                  Mã công thức Toán (LaTeX chuẩn):
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={displayMode}
                    onChange={(e) => setDisplayMode(e.target.checked)}
                    className="w-4 h-4 accent-teal-600"
                  />
                  Hiển thị dòng riêng cỡ lớn
                </label>
              </div>
              <textarea
                id="latex-box"
                ref={textareaRef}
                rows={3}
                value={latexInput}
                onChange={(e) => setLatexInput(e.target.value)}
                placeholder="Ví dụ: \dfrac{2x - 1}{x + 3} = \sqrt{5} hoặc 2^{3} \cdot 5 - 1"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              {katexPreview.error ? (
                <p className="mt-1 text-xs text-amber-700 font-medium">{katexPreview.error}</p>
              ) : null}
            </div>

            {/* Live Dual Preview: Desktop + Mobile 320px */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-1.5">
                <div className="text-xs font-bold text-teal-900">
                  Xem ngay kết quả trên Máy tính:
                </div>
                <div className="min-h-[68px] rounded-lg bg-white border border-teal-100 p-3 flex items-center justify-center overflow-x-auto">
                  {katexPreview.html ? (
                    <div
                      className="text-xl"
                      dangerouslySetInnerHTML={{ __html: katexPreview.html }}
                    />
                  ) : (
                    <span className="text-xs text-slate-400">Nhập công thức để xem trước...</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <div className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5 text-teal-700" />
                  Xem trước trên Điện thoại hẹp (320px):
                </div>
                <div className="mx-auto w-full max-w-[290px] min-h-[68px] rounded-lg bg-white border border-slate-200 p-3 flex items-center justify-center overflow-x-auto">
                  {katexPreview.html ? (
                    <div
                      className="text-base math-inline-wrap"
                      dangerouslySetInnerHTML={{ __html: katexPreview.html }}
                    />
                  ) : (
                    <span className="text-xs text-slate-400">Khung điện thoại...</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                onChange={(e) => handleUploadFormulaImage(e.target.files)}
                className="sr-only"
                id="formula-img-upload"
              />
              <label
                htmlFor="formula-img-upload"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                {uploadingImg ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ImagePlus className="w-4 h-4" />
                )}
                {uploadingImg ? 'Đang tải ảnh lên...' : 'Chọn ảnh công thức từ máy tính (PNG, JPG, SVG)'}
              </label>
              <p className="text-xs text-slate-500 mt-1.5">
                Mẹo: Thầy có thể chụp ảnh vùng công thức từ MathType / Word (Snipping Tool) và tải lên đây để thay thế chính xác.
              </p>
            </div>

            {replacementAssetId ? (
              <div className="rounded-xl border border-teal-200 bg-white p-4 space-y-2">
                <div className="text-xs font-bold text-teal-900">
                  Xem trước ảnh công thức sẽ hiển thị cho học sinh:
                </div>
                <div className="flex items-center justify-center min-h-[72px] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/assets/${replacementAssetId}`}
                    alt="Ảnh công thức thay thế"
                    className="max-h-24 w-auto max-w-full object-contain"
                  />
                </div>
              </div>
            ) : null}
          </div>
        )}

        {uploadErr ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
            {uploadErr}
          </div>
        ) : null}
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
        <div>
          {!isCreatingNew && onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa công thức này
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Hủy sửa (Trở về cũ)
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Xác nhận công thức
          </button>
        </div>
      </div>
    </dialog>
  );
}
