'use client';

import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Compass,
  CornerDownLeft,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Sigma,
  Table2,
  Trash2,
  Type,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import {
  parseInlineTextToBlocks,
  resolveDisplayImageUrl,
  serializeBlocksToRawText,
} from '@/lib/question-raw-serializer';
import type { ContentBlock, TableCellData } from '@/lib/types';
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
  const [driveUrlOpen, setDriveUrlOpen] = useState(false);
  const [driveUrlDraft, setDriveUrlDraft] = useState('');

  const [formulaModal, setFormulaModal] = useState<{
    open: boolean;
    index: number | null;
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

  const uploadSingleImageBlob = async (fileOrBlob: File | Blob, targetReplaceIdx: number | null) => {
    setUploadError('');
    setUploadingImg(true);
    try {
      const fd = new FormData();
      const fileObj =
        fileOrBlob instanceof File
          ? fileOrBlob
          : new File([fileOrBlob], `pasted_${Date.now()}.png`, {
              type: fileOrBlob.type || 'image/png',
            });
      fd.set('file', fileObj);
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

      if (targetReplaceIdx !== null && targetReplaceIdx >= 0 && targetReplaceIdx < blocks.length) {
        updateBlockAt(targetReplaceIdx, newImgBlock);
      } else {
        onChange([...blocks, newImgBlock]);
      }
    } finally {
      setUploadingImg(false);
      setReplaceImageIdx(null);
      if (imgUploadRef.current) imgUploadRef.current.value = '';
    }
  };

  const handleImageFilePicked = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await uploadSingleImageBlob(files[0], replaceImageIdx);
  };

  // Handle Ctrl+V paste of screenshot / copied image from clipboard
  const handleClipboardPasteEvent = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type.startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          await uploadSingleImageBlob(file, replaceImageIdx);
          return;
        }
      }
    }
  };

  const handleReadClipboardButton = async (targetIdx: number | null) => {
    setUploadError('');
    if (!navigator.clipboard || !navigator.clipboard.read) {
      setUploadError('Trình duyệt không mở quyền đọc trực tiếp nút này — thầy hãy bấm vào khung rồi nhấn tổ hợp phím Ctrl + V để dán ảnh.');
      return;
    }
    try {
      const clipItems = await navigator.clipboard.read();
      for (const item of clipItems) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          await uploadSingleImageBlob(blob, targetIdx);
          return;
        }
      }
      setUploadError('Trong bộ nhớ tạm chưa có ảnh chụp màn hình. Thầy hãy chụp ảnh (Win + Shift + S) hoặc Copy ảnh rồi bấm dán lại.');
    } catch {
      setUploadError('Hãy bấm chuột vào khung này rồi nhấn Ctrl + V để dán ảnh trực tiếp.');
    }
  };

  const handleConfirmDriveUrl = () => {
    const url = driveUrlDraft.trim();
    if (!url) return;
    const newImg: ContentBlock = {
      type: 'image',
      assetId: '',
      externalUrl: url,
      alt: 'Hình vẽ liên kết Google Drive',
    };
    if (replaceImageIdx !== null && replaceImageIdx >= 0 && replaceImageIdx < blocks.length) {
      updateBlockAt(replaceImageIdx, newImg);
    } else {
      onChange([...blocks, newImg]);
    }
    setDriveUrlDraft('');
    setDriveUrlOpen(false);
    setReplaceImageIdx(null);
  };

  const handleInsertDefaultTable = () => {
    const defaultRows: TableCellData[][] = [
      [
        { blocks: [{ type: 'text', text: 'Giá trị (x)', bold: true }], isHeader: true },
        { blocks: [{ type: 'text', text: '1', bold: true }], isHeader: true },
        { blocks: [{ type: 'text', text: '2', bold: true }], isHeader: true },
        { blocks: [{ type: 'text', text: '3', bold: true }], isHeader: true },
      ],
      [
        { blocks: [{ type: 'text', text: 'Tần số (n)' }] },
        { blocks: [{ type: 'text', text: '5' }] },
        { blocks: [{ type: 'text', text: '8' }] },
        { blocks: [{ type: 'text', text: '7' }] },
      ],
    ];
    onChange([...blocks, { type: 'table', rows: defaultRows }]);
  };

  return (
    <div
      onPaste={handleClipboardPasteEvent}
      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
    >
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

          {!compact ? (
            <button
              type="button"
              onClick={handleInsertDefaultTable}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
            >
              <Table2 className="w-3 h-3" />
              + Bảng số liệu
            </button>
          ) : null}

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
            onClick={() => handleReadClipboardButton(null)}
            title="Dán ảnh chụp màn hình từ Clipboard (hoặc nhấn Ctrl + V)"
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-400 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-950 hover:bg-indigo-100 cursor-pointer"
          >
            {uploadingImg ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <ClipboardPaste className="w-3 h-3" />
            )}
            Dán ảnh (Ctrl+V)
          </button>

          <button
            type="button"
            disabled={uploadingImg}
            onClick={() => {
              setReplaceImageIdx(null);
              imgUploadRef.current?.click();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <ImagePlus className="w-3 h-3" />
            Chọn tệp ảnh
          </button>

          <button
            type="button"
            onClick={() => {
              setReplaceImageIdx(null);
              setDriveUrlOpen((o) => !o);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
          >
            <Link2 className="w-3 h-3" />
            Link ảnh Drive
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

      {driveUrlOpen ? (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/70 p-2.5">
          <input
            type="url"
            value={driveUrlDraft}
            onChange={(e) => setDriveUrlDraft(e.target.value)}
            placeholder="Dán link chia sẻ ảnh Google Drive (https://drive.google.com/file/d/.../view) hoặc link ảnh trực tiếp..."
            className="flex-1 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleConfirmDriveUrl}
              className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
            >
              {replaceImageIdx !== null ? 'Thay bằng link này' : 'Chèn ảnh từ link'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDriveUrlOpen(false);
                setReplaceImageIdx(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      ) : null}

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
          Xem trước hiển thị (Mẹo: bấm vào khung rồi nhấn Ctrl+V để dán thẳng ảnh vừa chụp):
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
          <span className="text-xs italic text-slate-400">
            (Chưa có nội dung — bấm + Đoạn chữ, + Công thức, + Bảng hoặc nhấn Ctrl+V để dán ảnh)
          </span>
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
                    src={resolveDisplayImageUrl(blk.assetId, blk.externalUrl)}
                    alt={blk.alt || 'Hình vẽ'}
                    className="h-14 w-auto max-w-[140px] object-contain rounded border border-slate-200 p-0.5 bg-slate-50"
                  />
                  <div className="flex-1 min-w-[160px] space-y-1.5">
                    <input
                      type="text"
                      value={blk.caption || ''}
                      onChange={(e) =>
                        updateBlockAt(idx, { ...blk, caption: e.target.value || undefined })
                      }
                      placeholder="Chú thích dưới hình (tuỳ chọn)..."
                      className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleReadClipboardButton(idx)}
                        className="inline-flex items-center gap-1 rounded border border-indigo-400 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-950 hover:bg-indigo-100 cursor-pointer"
                      >
                        <ClipboardPaste className="w-3 h-3" />
                        Dán ảnh đè
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReplaceImageIdx(idx);
                          imgUploadRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <ImagePlus className="w-3 h-3" />
                        Chọn tệp khác
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReplaceImageIdx(idx);
                          setDriveUrlDraft(blk.externalUrl || '');
                          setDriveUrlOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                      >
                        <Link2 className="w-3 h-3" />
                        Đổi link Drive
                      </button>
                    </div>
                  </div>
                </div>
              ) : blk.type === 'line_break' ? (
                <span className="text-slate-400 italic py-1 inline-block">
                  ↵ Ngắt xuống dòng mới
                </span>
              ) : blk.type === 'table' ? (
                <div className="space-y-2 py-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700">
                      Bảng dữ liệu ({blk.rows.length} dòng × {blk.rows[0]?.length || 0} cột) — gõ công thức dạng <code>$x^2$</code> ngay trong ô:
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const cols = Math.max(2, blk.rows[0]?.length || 2);
                          const newRow: TableCellData[] = Array.from({ length: cols }, () => ({
                            blocks: [{ type: 'text', text: '' }],
                          }));
                          updateBlockAt(idx, { ...blk, rows: [...blk.rows, newRow] });
                        }}
                        className="inline-flex items-center gap-0.5 rounded border border-teal-300 bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-900 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Dòng
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextRows: TableCellData[][] = blk.rows.map((r, rI) => [
                            ...r,
                            {
                              blocks: [{ type: 'text' as const, text: '' }],
                              ...(rI === 0 ? { isHeader: true } : {}),
                            },
                          ]);
                          updateBlockAt(idx, { ...blk, rows: nextRows });
                        }}
                        className="inline-flex items-center gap-0.5 rounded border border-teal-300 bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-900 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Cột
                      </button>
                      {blk.rows.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateBlockAt(idx, { ...blk, rows: blk.rows.slice(0, -1) })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          - Dòng cuối
                        </button>
                      ) : null}
                      {(blk.rows[0]?.length || 0) > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateBlockAt(idx, {
                              ...blk,
                              rows: blk.rows.map((r) => (r.length > 1 ? r.slice(0, -1) : r)),
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          - Cột cuối
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded border border-slate-300">
                    <table className="min-w-full border-collapse text-xs">
                      <tbody>
                        {blk.rows.map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100' : 'bg-white'}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="border border-slate-300 p-1">
                                <input
                                  type="text"
                                  defaultValue={serializeBlocksToRawText(cell.blocks)}
                                  onBlur={(e) => {
                                    const nextRows = blk.rows.map((rr, rrI) =>
                                      rr.map((cc, ccI) =>
                                        rrI === rIdx && ccI === cIdx
                                          ? {
                                              ...cc,
                                              blocks: parseInlineTextToBlocks(e.target.value),
                                            }
                                          : cc
                                      )
                                    );
                                    updateBlockAt(idx, { ...blk, rows: nextRows });
                                  }}
                                  className="w-full min-w-[72px] rounded border border-transparent hover:border-slate-300 focus:border-teal-600 bg-transparent px-1.5 py-1 text-xs focus:bg-white focus:outline-none"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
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
