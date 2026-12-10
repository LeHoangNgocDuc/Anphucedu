'use client';

import {
  ArrowDown,
  ArrowUp,
  Compass,
  CornerDownLeft,
  ImagePlus,
  Loader2,
  Pencil,
  Sigma,
  Trash2,
  Type,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import type { ContentBlock } from '@/lib/types';
import {
  FormulaEditorModal,
  type FormulaContentBlock,
} from './FormulaEditorModal';
import { RichBlocks } from './RichBlocks';
import { TikzEditorModal, type TikzContentBlock } from './TikzEditorModal';

export function BlockListEditor({
  label,
  blocks,
  examVersionId,
  compact = false,
  onChange,
}: {
  label: string;
  blocks: ContentBlock[];
  examVersionId?: string | null;
  compact?: boolean;
  onChange: (nextBlocks: ContentBlock[]) => void;
}) {
  const imgUploadRef = useRef<HTMLInputElement | null>(null);
  const [replaceImageIdx, setReplaceImageIdx] = useState<number | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [formulaModal, setFormulaModal] = useState<{
    open: boolean;
    index: number | null; // null = insert new formula at end (or after selected)
    insertAfterIndex?: number | null;
    block: FormulaContentBlock | null;
  }>({ open: false, index: null, block: null });

  const [tikzModal, setTikzModal] = useState<{
    open: boolean;
    index: number | null;
    block: TikzContentBlock | null;
  }>({ open: false, index: null, block: null });

  const updateBlockAt = (idx: number, nextBlk: ContentBlock) => {
    const copy = [...blocks];
    copy[idx] = nextBlk;
    onChange(copy);
  };

  const removeBlockAt = (idx: number) => {
    onChange(blocks.filter((_, i) => i !== idx));
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    onChange(copy);
  };

  const insertBlockAfter = (afterIdx: number, blk: ContentBlock) => {
    const copy = [...blocks];
    copy.splice(afterIdx + 1, 0, blk);
    onChange(copy);
  };

  const handleImageFilePicked = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.set('file', files[0]);
      fd.set('assetKind', 'question_image');
      if (examVersionId) fd.set('examVersionId', examVersionId);

      const resp = await fetch('/api/admin/assets', {
        method: 'POST',
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok) {
        setUploadError(data.error || 'Không tải được hình vẽ.');
        return;
      }

      const newImgBlock: ContentBlock = {
        type: 'image',
        assetId: data.assetId,
        alt: `Hình vẽ (${data.originalName || 'minh họa'})`,
        ...(data.width ? { width: data.width } : {}),
        ...(data.height ? { height: data.height } : {}),
      };

      if (replaceImageIdx !== null && replaceImageIdx >= 0 && replaceImageIdx < blocks.length) {
        updateBlockAt(replaceImageIdx, newImgBlock);
      } else {
        onChange([...blocks, newImgBlock]);
      }
    } finally {
      setUploadingImg(false);
      setReplaceImageIdx(null);
      if (imgUploadRef.current) imgUploadRef.current.value = '';
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800">{label}</span>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange([...blocks, { type: 'text', text: ' ' }])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <Type className="w-3 h-3" />
            + Đoạn chữ
          </button>

          <button
            type="button"
            onClick={() =>
              setFormulaModal({
                open: true,
                index: null,
                insertAfterIndex: blocks.length - 1,
                block: { type: 'formula', latex: '' },
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-teal-400 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
          >
            <Sigma className="w-3 h-3" />
            + Công thức Toán
          </button>

          <button
            type="button"
            onClick={() =>
              setTikzModal({
                open: true,
                index: null,
                block: null,
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
          >
            <Compass className="w-3 h-3" />
            + Hình LaTeX (TikZ)
          </button>

          <button
            type="button"
            disabled={uploadingImg}
            onClick={() => {
              setReplaceImageIdx(null);
              imgUploadRef.current?.click();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
          >
            {uploadingImg ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <ImagePlus className="w-3 h-3" />
            )}
            + Ảnh hình vẽ
          </button>

          {!compact ? (
            <button
              type="button"
              onClick={() => onChange([...blocks, { type: 'line_break' }])}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <CornerDownLeft className="w-3 h-3" />
              Xuống dòng
            </button>
          ) : null}
        </div>
      </div>

      <input
        ref={imgUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        onChange={(e) => handleImageFilePicked(e.target.files)}
        className="sr-only"
      />

      {uploadError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-900">
          {uploadError}
        </div>
      ) : null}

      {/* Live Preview Box */}
      <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-sm">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
          Xem trước hiển thị:
        </div>
        {blocks.length > 0 ? (
          <RichBlocks
            blocks={blocks}
            onEditFormulaAtIndex={(bIdx, fBlk) =>
              setFormulaModal({ open: true, index: bIdx, block: fBlk })
            }
            onEditTikzAtIndex={(bIdx, tBlk) =>
              setTikzModal({ open: true, index: bIdx, block: tBlk })
            }
          />
        ) : (
          <span className="text-xs italic text-slate-400">(Chưa có nội dung — bấm + Đoạn chữ hoặc + Công thức)</span>
        )}
      </div>

      {/* Granular Editable Segments */}
      <div className="space-y-1.5">
        {blocks.map((blk, idx) => (
          <div
            key={idx}
            className="flex flex-wrap sm:flex-nowrap items-start gap-1.5 rounded-lg border border-slate-200 bg-white p-2 text-xs"
          >
            <span className="inline-flex items-center justify-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 shrink-0 mt-1">
              {blk.type === 'text'
                ? 'Chữ'
                : blk.type === 'formula'
                ? 'Công thức'
                : blk.type === 'tikz'
                ? 'Hình LaTeX'
                : blk.type === 'image'
                ? 'Ảnh hình'
                : blk.type === 'line_break'
                ? 'Xuống dòng'
                : 'Bảng'}
            </span>

            <div className="flex-1 min-w-[180px]">
              {blk.type === 'text' ? (
                <textarea
                  rows={compact ? 1 : 2}
                  value={blk.text}
                  onChange={(e) => updateBlockAt(idx, { ...blk, text: e.target.value })}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs sm:text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              ) : blk.type === 'formula' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 py-0.5">
                  <code className="rounded bg-teal-50 px-2 py-1 text-xs text-teal-950 break-all">
                    {blk.latex || (blk.assetId ? '[Ảnh công thức MathType]' : '[Công thức rỗng]')}
                  </code>
                  <button
                    type="button"
                    onClick={() => setFormulaModal({ open: true, index: idx, block: blk })}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    Sửa công thức
                  </button>
                </div>
              ) : blk.type === 'tikz' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 py-0.5">
                  <code className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-950 truncate max-w-xs">
                    {blk.code.replace(/\s+/g, ' ').slice(0, 75)}...
                  </code>
                  <button
                    type="button"
                    onClick={() => setTikzModal({ open: true, index: idx, block: blk })}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    Sửa mã hình LaTeX
                  </button>
                </div>
              ) : blk.type === 'image' ? (
                <div className="flex flex-wrap items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/assets/${blk.assetId}`}
                    alt={blk.alt || 'Hình vẽ'}
                    className="h-14 w-auto max-w-[140px] object-contain rounded border border-slate-200 p-0.5 bg-slate-50"
                  />
                  <div className="flex-1 min-w-[140px] space-y-1">
                    <input
                      type="text"
                      value={blk.caption || ''}
                      onChange={(e) =>
                        updateBlockAt(idx, { ...blk, caption: e.target.value || undefined })
                      }
                      placeholder="Chú thích dưới hình (tuỳ chọn)..."
                      className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceImageIdx(idx);
                        imgUploadRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                    >
                      <ImagePlus className="w-3 h-3" />
                      Thay hình vẽ khác
                    </button>
                  </div>
                </div>
              ) : blk.type === 'line_break' ? (
                <span className="text-slate-400 italic py-1 inline-block">
                  ↵ Ngắt xuống dòng mới
                </span>
              ) : (
                <span className="text-slate-600 py-1 inline-block">
                  Bảng số liệu ({blk.rows.length} dòng) — giữ nguyên cấu trúc bảng gốc
                </span>
              )}
            </div>

            {/* Block Reorder / Insert Formula After / Delete Controls */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title="Chèn công thức Toán ngay sau phần này"
                onClick={() =>
                  setFormulaModal({
                    open: true,
                    index: null,
                    insertAfterIndex: idx,
                    block: { type: 'formula', latex: '' },
                  })
                }
                className="rounded p-1 text-teal-700 hover:bg-teal-50 cursor-pointer"
              >
                <Sigma className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === 0}
                title="Đưa lên trước"
                onClick={() => moveBlock(idx, -1)}
                className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === blocks.length - 1}
                title="Đưa xuống sau"
                onClick={() => moveBlock(idx, 1)}
                className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Xóa thành phần này"
                onClick={() => removeBlockAt(idx)}
                className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <FormulaEditorModal
        open={formulaModal.open}
        initialBlock={formulaModal.block}
        examVersionId={examVersionId}
        isCreatingNew={formulaModal.index === null}
        onSave={(updatedFormula) => {
          if (formulaModal.index !== null) {
            updateBlockAt(formulaModal.index, updatedFormula);
          } else {
            const after =
              formulaModal.insertAfterIndex !== undefined &&
              formulaModal.insertAfterIndex !== null
                ? formulaModal.insertAfterIndex
                : blocks.length - 1;
            insertBlockAfter(after, updatedFormula);
          }
          setFormulaModal({ open: false, index: null, block: null });
        }}
        onDelete={
          formulaModal.index !== null
            ? () => {
                removeBlockAt(formulaModal.index!);
                setFormulaModal({ open: false, index: null, block: null });
              }
            : undefined
        }
        onClose={() => setFormulaModal({ open: false, index: null, block: null })}
      />

      <TikzEditorModal
        open={tikzModal.open}
        initialBlock={tikzModal.block}
        isCreatingNew={tikzModal.index === null}
        onSave={(updatedTikz) => {
          if (tikzModal.index !== null) {
            updateBlockAt(tikzModal.index, updatedTikz);
          } else {
            onChange([...blocks, updatedTikz]);
          }
          setTikzModal({ open: false, index: null, block: null });
        }}
        onDelete={
          tikzModal.index !== null
            ? () => {
                removeBlockAt(tikzModal.index!);
                setTikzModal({ open: false, index: null, block: null });
              }
            : undefined
        }
        onClose={() => setTikzModal({ open: false, index: null, block: null })}
      />
    </div>
  );
}
