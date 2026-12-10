'use client';

import { Check, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  TIKZ_GRADE_TABS,
  TIKZ_TEMPLATES_6_TO_12,
  type TikzTemplateItem,
} from '@/lib/tikz-templates';
import { compileTikzToSvg } from '@/lib/tikz-to-svg';
import type { ContentBlock } from '@/lib/types';

export type TikzContentBlock = Extract<ContentBlock, { type: 'tikz' }>;

export function TikzEditorModal({
  open,
  initialBlock,
  isCreatingNew = false,
  onSave,
  onDelete,
  onClose,
}: {
  open: boolean;
  initialBlock: TikzContentBlock | null;
  isCreatingNew?: boolean;
  onSave: (updated: TikzContentBlock) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [code, setCode] = useState('');
  const [caption, setCaption] = useState('');
  const [activeGrade, setActiveGrade] = useState<TikzTemplateItem['grade']>('9');

  const gradeTemplates = useMemo(
    () => TIKZ_TEMPLATES_6_TO_12.filter((t) => t.grade === activeGrade),
    [activeGrade]
  );

  useEffect(() => {
    if (!open) {
      if (dialogRef.current?.open) dialogRef.current.close();
      return;
    }
    setCode(initialBlock?.code || TIKZ_TEMPLATES_6_TO_12[0].code);
    setCaption(initialBlock?.caption || '');
    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  }, [open, initialBlock]);

  const compiled = useMemo(() => compileTikzToSvg(code), [code]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tikz-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[96vw] max-w-4xl max-h-[94dvh] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
        <h2 id="tikz-editor-title" className="text-base sm:text-lg font-bold text-slate-900">
          {isCreatingNew
            ? 'Chèn Hình vẽ Hình học bằng mã LaTeX (TikZ)'
            : 'Sửa mã Hình học LaTeX (TikZ)'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
          Hủy
        </button>
      </div>

      <div className="p-5 space-y-4 overflow-y-auto max-h-[calc(94dvh-130px)]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-700">
              Thư viện mẫu hình học &amp; đồ thị LaTeX TikZ (Toán 6 – Toán 12):
            </div>
            <div className="flex flex-wrap gap-1">
              {TIKZ_GRADE_TABS.map((tab) => (
                <button
                  key={tab.grade}
                  type="button"
                  onClick={() => setActiveGrade(tab.grade)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors ${
                    activeGrade === tab.grade
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {gradeTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setCode(tpl.code)}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:border-teal-600 hover:bg-teal-50 cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Mã LaTeX TikZ (<code>\begin&#123;tikzpicture&#125; ... \end&#123;tikzpicture&#125;</code>):
            </label>
            <textarea
              rows={13}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Chú thích dưới hình (tuỳ chọn, ví dụ: Hình 1)..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-teal-900">
              Xem trước Hình học Vector (hiển thị sắc nét trên cả Điện thoại & Máy tính):
            </div>
            <div className="min-h-[260px] rounded-2xl border border-teal-200 bg-slate-50 p-4 flex items-center justify-center overflow-auto">
              {compiled ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(compiled.svg)}`}
                  alt="Xem trước hình học TikZ"
                  className="max-h-[290px] w-auto max-w-full object-contain bg-white rounded-xl p-2 border border-slate-200"
                />
              ) : (
                <p className="text-xs text-amber-800 text-center">
                  Chưa nhận diện được lệnh vẽ trong khối <code>\begin&#123;tikzpicture&#125;...\end&#123;tikzpicture&#125;</code>.
                </p>
              )}
            </div>
          </div>
        </div>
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
              Xóa hình này
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!compiled}
            onClick={() =>
              onSave({
                type: 'tikz',
                code: code.trim(),
                ...(caption.trim() ? { caption: caption.trim() } : {}),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Lưu Hình học LaTeX
          </button>
        </div>
      </div>
    </dialog>
  );
}
