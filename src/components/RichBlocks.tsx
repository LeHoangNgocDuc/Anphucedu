'use client';

import katex from 'katex';
import { Maximize2, X } from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import type { ContentBlock } from '@/lib/types';

function FormulaSpan({
  latex,
  displayMode,
  assetId,
  fallbackText,
  onZoom,
}: {
  latex: string;
  displayMode?: boolean;
  assetId?: string;
  fallbackText?: string;
  onZoom: (payload: { kind: 'formula'; html?: string; assetUrl?: string; latex?: string }) => void;
}) {
  const renderedHtml = useMemo(() => {
    if (!latex) return null;
    try {
      return katex.renderToString(latex, {
        throwOnError: false,
        displayMode: Boolean(displayMode),
        strict: false,
        trust: false,
      });
    } catch {
      return null;
    }
  }, [latex, displayMode]);

  if (renderedHtml) {
    return (
      <span
        role="button"
        tabIndex={0}
        title="Bấm để phóng to công thức Toán"
        onClick={(e) => {
          e.stopPropagation();
          onZoom({ kind: 'formula', html: renderedHtml, latex });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onZoom({ kind: 'formula', html: renderedHtml, latex });
          }
        }}
        className={`${
          displayMode ? 'math-display-wrap my-1' : 'math-inline-wrap mx-0.5'
        } cursor-zoom-in rounded px-0.5 hover:bg-teal-50/80 transition-colors`}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  if (assetId) {
    const url = `/api/assets/${assetId}`;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onZoom({ kind: 'formula', assetUrl: url });
        }}
        title="Bấm để phóng to ảnh công thức"
        className="inline-flex items-center align-middle mx-0.5 p-0.5 rounded hover:bg-teal-50 cursor-zoom-in"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={fallbackText || 'Công thức Toán'}
          className="inline-block max-h-14 w-auto object-contain"
        />
      </button>
    );
  }

  return (
    <code className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-sm">
      {fallbackText || latex || '[Công thức]'}
    </code>
  );
}

export function RichBlocks({
  blocks,
  className = '',
}: {
  blocks: ContentBlock[];
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [zoomItem, setZoomItem] = useState<{
    kind: 'formula' | 'image';
    html?: string;
    assetUrl?: string;
    alt?: string;
    latex?: string;
  } | null>(null);

  const openZoom = (item: NonNullable<typeof zoomItem>) => {
    setZoomItem(item);
    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  };

  const closeZoom = () => {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setZoomItem(null);
  };

  if (!blocks || blocks.length === 0) return null;

  return (
    <>
      <div className={`leading-relaxed text-slate-800 ${className}`}>
        {blocks.map((blk, idx) => {
          if (blk.type === 'line_break') {
            return <br key={idx} />;
          }

          if (blk.type === 'text') {
            let content: React.ReactNode = blk.text;
            if (blk.superscript) content = <sup>{content}</sup>;
            if (blk.subscript) content = <sub>{content}</sub>;
            if (blk.underline) content = <span className="underline">{content}</span>;
            if (blk.italic) content = <em>{content}</em>;
            if (blk.bold) content = <strong className="font-semibold text-slate-900">{content}</strong>;
            return (
              <span key={idx} className="whitespace-pre-wrap">
                {content}
              </span>
            );
          }

          if (blk.type === 'formula') {
            return (
              <FormulaSpan
                key={idx}
                latex={blk.latex}
                displayMode={blk.displayMode}
                assetId={blk.assetId}
                fallbackText={blk.fallbackText}
                onZoom={(payload) => openZoom(payload)}
              />
            );
          }

          if (blk.type === 'image') {
            const url = `/api/assets/${blk.assetId}`;
            return (
              <figure
                key={idx}
                className="my-3 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
              >
                <div className="relative group max-w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={blk.alt || 'Hình vẽ Toán học'}
                    onClick={(e) => {
                      e.stopPropagation();
                      openZoom({ kind: 'image', assetUrl: url, alt: blk.alt });
                    }}
                    className="max-h-[380px] w-auto max-w-full object-contain cursor-zoom-in mx-auto"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openZoom({ kind: 'image', assetUrl: url, alt: blk.alt });
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-300"
                  >
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Phóng to hình vẽ
                  </button>
                </div>
                {blk.caption ? (
                  <figcaption className="mt-1.5 text-xs text-slate-600 text-center">
                    {blk.caption}
                  </figcaption>
                ) : null}
              </figure>
            );
          }

          if (blk.type === 'table') {
            return (
              <div
                key={idx}
                tabIndex={0}
                role="region"
                aria-label="Bảng dữ liệu trong câu hỏi"
                className="table-region my-3 border border-slate-300 bg-white"
              >
                <table className="min-w-full border-collapse text-sm">
                  <tbody>
                    {blk.rows.map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50' : 'bg-white'}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            colSpan={cell.colspan || 1}
                            rowSpan={cell.rowspan || 1}
                            className="border border-slate-300 px-3 py-2 align-middle"
                          >
                            <RichBlocks blocks={cell.blocks} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          return null;
        })}
      </div>

      {/* Native accessible modal dialog for zooming formulas & geometry figures */}
      <dialog
        ref={dialogRef}
        aria-labelledby="zoom-modal-title"
        onClose={() => setZoomItem(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            closeZoom();
          }
        }}
        className="m-auto max-w-4xl w-[94vw] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h1 id="zoom-modal-title" className="text-base font-semibold text-slate-900">
            {zoomItem?.kind === 'formula' ? 'Xem rõ công thức Toán' : 'Phóng to hình vẽ minh họa'}
          </h1>
          <button
            type="button"
            onClick={closeZoom}
            aria-label="Đóng cửa sổ phóng to"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            Đóng
          </button>
        </div>
        <div className="p-6 overflow-auto max-h-[80vh] flex flex-col items-center justify-center bg-slate-50/50">
          {zoomItem?.html ? (
            <div
              className="text-2xl sm:text-3xl py-6 px-4 overflow-x-auto max-w-full bg-white rounded-xl border border-slate-200 shadow-xs"
              dangerouslySetInnerHTML={{ __html: zoomItem.html }}
            />
          ) : null}
          {zoomItem?.assetUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={zoomItem.assetUrl}
              alt={zoomItem.alt || 'Hình phóng to'}
              className="max-w-full h-auto object-contain bg-white p-4 rounded-xl border border-slate-200"
            />
          ) : null}
        </div>
      </dialog>
    </>
  );
}
