'use client';

import { Check, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { compileTikzToSvg } from '@/lib/tikz-to-svg';
import type { ContentBlock } from '@/lib/types';

export type TikzContentBlock = Extract<ContentBlock, { type: 'tikz' }>;

const TIKZ_TEMPLATES: Array<{ label: string; code: string }> = [
  {
    label: 'Hai đường thẳng song song a // b',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\draw[thick] (-3.2, 1.2) -- (3.2, 1.2);
  \\draw[thick] (-3.2, -1.2) -- (3.2, -1.2);
  \\draw[thick, blue] (-1.2, -2.0) -- (1.2, 2.0);
  \\coordinate (A) at (0.72, 1.2);
  \\coordinate (B) at (-0.72, -1.2);
  \\coordinate (Ar) at (2.5, 1.2);
  \\coordinate (Br) at (2.5, -1.2);
  \\coordinate (Ct) at (1.2, 2.0);
  \\tkzMarkAngle[size=0.55, red](B,A,Ar)
  \\tkzMarkAngle[size=0.55, blue](Br,B,A)
  \\tkzDrawPoints(A,B)
  \\node[above left] at (A) {$A$};
  \\node[above left] at (B) {$B$};
  \\node[above] at (2.9, 1.2) {$a$};
  \\node[above] at (2.9, -1.2) {$b$};
  \\node[right, blue] at (1.2, 1.95) {$c$};
  \\node[below right, red] at (1.05, 0.95) {$116^\\circ$};
  \\node[right, blue] at (-0.05, -0.95) {$x$};
\\end{tikzpicture}`,
  },
  {
    label: 'Tam giác cân & đường trung tuyến/cao',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (B) at (-2.4, 0);
  \\coordinate (C) at (2.4, 0);
  \\coordinate (H) at (0, 0);
  \\coordinate (A) at (0, 3.1);
  \\draw[thick] (A) -- (B) -- (C) -- cycle;
  \\draw[thick, dashed, blue] (A) -- (H);
  \\tkzMarkRightAngle[size=0.25](C,H,A)
  \\tkzMarkSegments[mark=|](A,B A,C)
  \\tkzMarkSegments[mark=||](B,H H,C)
  \\tkzDrawPoints(A,B,C,H)
  \\node[above] at (A) {$A$};
  \\node[below left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below] at (H) {$H$};
\\end{tikzpicture}`,
  },
  {
    label: 'Tam giác vuông & phân giác',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\coordinate (A) at (0, 0);
  \\coordinate (B) at (0, 3.0);
  \\coordinate (C) at (4.4, 0);
  \\coordinate (D) at (1.55, 0);
  \\coordinate (E) at ($(B)!(D)!(C)$);
  \\draw[thick] (A) -- (B) -- (C) -- cycle;
  \\draw[thick, blue] (B) -- (D);
  \\draw[thick, dashed, red] (D) -- (E);
  \\tkzMarkRightAngle[size=0.25](B,A,C)
  \\tkzMarkRightAngle[size=0.25, red](D,E,C)
  \\tkzDrawPoints(A,B,C,D,E)
  \\node[below left] at (A) {$A$};
  \\node[above left] at (B) {$B$};
  \\node[below right] at (C) {$C$};
  \\node[below, blue] at (D) {$D$};
  \\node[above right, red] at (E) {$E$};
\\end{tikzpicture}`,
  },
  {
    label: 'Tia số nằm ngang',
    code: `\\begin{tikzpicture}[scale=1.0]
  \\draw[thick, ->] (0, 0) -- (7.4, 0);
  \\draw[thick] (0, -0.15) -- (0, 0.15);
  \\coordinate (A) at (1.8, 0);
  \\coordinate (B) at (4.0, 0);
  \\coordinate (C) at (6.0, 0);
  \\tkzDrawPoints(A,B,C)
  \\node[below] at (0, -0.15) {$0$};
  \\node[below] at (A) {$a$};
  \\node[below] at (B) {$b$};
  \\node[below] at (C) {$c$};
\\end{tikzpicture}`,
  },
];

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

  useEffect(() => {
    if (!open) {
      if (dialogRef.current?.open) dialogRef.current.close();
      return;
    }
    setCode(initialBlock?.code || TIKZ_TEMPLATES[0].code);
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
        <div>
          <div className="text-xs font-bold text-slate-700 mb-1.5">
            Mẫu hình học LaTeX TikZ chèn nhanh:
          </div>
          <div className="flex flex-wrap gap-2">
            {TIKZ_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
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
