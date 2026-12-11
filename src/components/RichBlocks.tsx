'use client';

import katex from 'katex';
import {
  AlertTriangle,
  ImageOff,
  Loader2,
  Maximize2,
  Pencil,
  RefreshCw,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveDisplayImageUrl } from '@/lib/question-raw-serializer';
import { compileTikzToSvg } from '@/lib/tikz-to-svg';
import type { ContentBlock } from '@/lib/types';

function FormulaSpan({
  latex,
  displayMode,
  assetId,
  fallbackText,
  onZoom,
  onEditFormula,
}: {
  latex: string;
  displayMode?: boolean;
  assetId?: string;
  fallbackText?: string;
  onZoom: (payload: {
    kind: 'formula';
    html?: string;
    assetUrl?: string;
    latex?: string;
  }) => void;
  onEditFormula?: () => void;
}) {
  const [imgErr, setImgErr] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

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
      <span className="inline-flex items-center align-middle max-w-full gap-1">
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
        {onEditFormula ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditFormula();
            }}
            title="Sửa công thức Toán này"
            className="inline-flex items-center justify-center rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer shrink-0"
          >
            <Pencil className="w-3 h-3 mr-0.5" />
            Sửa
          </button>
        ) : null}
      </span>
    );
  }

  if (assetId) {
    const url = `/api/assets/${assetId}${retryKey ? `?r=${retryKey}` : ''}`;
    return (
      <span className="inline-flex items-center align-middle gap-1 mx-0.5">
        {imgErr ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setImgErr(false);
              setRetryKey((k) => k + 1);
            }}
            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900"
          >
            <RefreshCw className="w-3 h-3" />
            Tải lại công thức
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onZoom({ kind: 'formula', assetUrl: url });
            }}
            title="Bấm để phóng to ảnh công thức"
            className="inline-flex items-center align-middle p-0.5 rounded hover:bg-teal-50 cursor-zoom-in bg-white border border-slate-100"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={fallbackText || 'Công thức Toán'}
              onError={() => setImgErr(true)}
              className="inline-block max-h-14 w-auto max-w-full object-contain"
            />
          </button>
        )}
        {onEditFormula ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditFormula();
            }}
            className="inline-flex items-center rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
          >
            <Pencil className="w-3 h-3 mr-0.5" />
            Sửa CT
          </button>
        ) : null}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <code className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-sm">
        {fallbackText || latex || '[Công thức cần kiểm tra]'}
      </code>
      {onEditFormula ? (
        <button
          type="button"
          onClick={onEditFormula}
          className="rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800 cursor-pointer"
        >
          Nhập lại CT
        </button>
      ) : null}
    </span>
  );
}

function ExamFigure({
  assetId,
  externalUrl,
  alt,
  caption,
  hintWidth,
  hintHeight,
  onZoom,
  onImageLoadError,
}: {
  assetId: string;
  externalUrl?: string;
  alt?: string;
  caption?: string;
  hintWidth?: number;
  hintHeight?: number;
  onZoom: (url: string, alt?: string) => void;
  onImageLoadError?: (assetId: string) => void;
}) {
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [retryCount, setRetryCount] = useState(0);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(
    hintWidth && hintHeight ? { w: hintWidth, h: hintHeight } : null
  );

  const url = resolveDisplayImageUrl(assetId, externalUrl, retryCount);

  const triggerReload = useCallback(() => {
    setState('loading');
    setRetryCount((c) => c + 1);
  }, []);

  // Automatically reload image when mobile phone regains network connectivity
  useEffect(() => {
    if (state !== 'error') return;
    const handleOnline = () => {
      triggerReload();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [state, triggerReload]);

  // Detect ultra-wide figures (e.g. horizontal number lines 697x68) so they remain crisp & scrollable inside their own box without shrinking labels to <20px or breaking page width!
  const isUltraWide =
    naturalDims !== null && naturalDims.h > 0 && naturalDims.w / naturalDims.h > 3.2;

  return (
    <figure className="my-3 w-full max-w-full rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
      {state === 'loading' ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-6 text-xs font-medium text-slate-500 bg-slate-50 rounded-lg"
        >
          <Loader2 className="w-4 h-4 animate-spin text-teal-600" aria-hidden="true" />
          Đang tải hình vẽ minh họa...
        </div>
      ) : null}

      {state === 'error' ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-center"
        >
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-amber-950">
            <ImageOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>Không tải được hình vẽ (có thể do kết nối mạng yếu)</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerReload();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Bấm để tải lại hình
          </button>
        </div>
      ) : null}

      <div
        className={`${state === 'error' ? 'hidden' : 'block'} ${
          isUltraWide ? 'overflow-x-auto max-w-full pb-1' : 'flex justify-center max-w-full'
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt || 'Hình vẽ Toán học'}
          loading="eager"
          decoding="async"
          onLoad={(e) => {
            const el = e.currentTarget;
            if (el.naturalWidth > 0 && el.naturalHeight > 0) {
              setNaturalDims({ w: el.naturalWidth, h: el.naturalHeight });
            }
            setState('loaded');
          }}
          onError={() => {
            setState('error');
            if (assetId) onImageLoadError?.(assetId);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (state === 'loaded') {
              onZoom(url, alt);
            }
          }}
          className={
            isUltraWide
              ? 'block h-auto min-h-[54px] max-h-[260px] w-auto max-w-none object-contain cursor-zoom-in mx-auto'
              : 'block w-auto h-auto max-w-full max-h-[360px] object-contain cursor-zoom-in mx-auto'
          }
        />
      </div>

      {state === 'loaded' ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {isUltraWide ? (
            <span className="text-[11px] text-slate-500">
              ↔ Vuốt ngang trong khung hình hoặc bấm phóng to để xem rõ số đo
            </span>
          ) : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onZoom(url, alt);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-300 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            Phóng to toàn màn hình
          </button>
        </div>
      ) : null}

      {caption ? (
        <figcaption className="mt-1.5 text-xs text-slate-600 text-center">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

function TikzFigure({
  code,
  caption,
  fallbackAssetId,
  onZoom,
  onEditTikz,
  onImageLoadError,
}: {
  code: string;
  caption?: string;
  fallbackAssetId?: string;
  onZoom: (svgDataUrl: string, alt?: string) => void;
  onEditTikz?: () => void;
  onImageLoadError?: (assetId: string) => void;
}) {
  const compiled = useMemo(() => compileTikzToSvg(code), [code]);

  if (!compiled && fallbackAssetId) {
    return (
      <ExamFigure
        assetId={fallbackAssetId}
        alt="Hình vẽ Hình học"
        caption={caption}
        onZoom={onZoom}
        onImageLoadError={onImageLoadError}
      />
    );
  }

  if (!compiled) {
    return (
      <div className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1.5">
        <div className="font-bold flex items-center justify-between gap-2">
          <span>Mã Hình học LaTeX (TikZ) cần giáo viên kiểm tra cú pháp:</span>
          {onEditTikz ? (
            <button
              type="button"
              onClick={onEditTikz}
              className="rounded-lg bg-teal-600 px-2.5 py-1 text-white font-bold cursor-pointer"
            >
              Sửa mã hình LaTeX
            </button>
          ) : null}
        </div>
        <pre className="overflow-x-auto rounded bg-white p-2 font-mono text-[11px] border border-amber-200">
          {code}
        </pre>
      </div>
    );
  }

  const svgDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(compiled.svg)}`;
  const isUltraWide = compiled.height > 0 && compiled.width / compiled.height > 3.2;

  return (
    <figure className="my-3 w-full max-w-full rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
      <div
        className={
          isUltraWide
            ? 'overflow-x-auto max-w-full pb-1'
            : 'flex justify-center max-w-full'
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={svgDataUrl}
          alt={caption || 'Hình vẽ Hình học LaTeX'}
          width={compiled.width}
          height={compiled.height}
          onClick={(e) => {
            e.stopPropagation();
            onZoom(svgDataUrl, caption || 'Hình vẽ Hình học LaTeX');
          }}
          className={
            isUltraWide
              ? 'block h-auto min-h-[54px] max-h-[260px] w-auto max-w-none object-contain cursor-zoom-in mx-auto'
              : 'block w-auto h-auto max-w-full max-h-[340px] object-contain cursor-zoom-in mx-auto'
          }
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        {isUltraWide ? (
          <span className="text-[11px] text-slate-500">
            ↔ Vuốt ngang trong khung hình hoặc bấm phóng to để xem rõ ký hiệu
          </span>
        ) : null}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onZoom(svgDataUrl, caption || 'Hình vẽ Hình học LaTeX');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-300 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          Phóng to toàn màn hình
        </button>

        {onEditTikz ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditTikz();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Sửa mã hình LaTeX
          </button>
        ) : null}
      </div>

      {caption ? (
        <figcaption className="mt-1.5 text-xs text-slate-600 text-center">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

export function RichBlocks({
  blocks,
  className = '',
  onEditFormulaAtIndex,
  onEditTikzAtIndex,
  onImageLoadError,
}: {
  blocks: ContentBlock[];
  className?: string;
  onEditFormulaAtIndex?: (blockIndex: number, block: Extract<ContentBlock, { type: 'formula' }>) => void;
  onEditTikzAtIndex?: (blockIndex: number, block: Extract<ContentBlock, { type: 'tikz' }>) => void;
  onImageLoadError?: (assetId: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomItem, setZoomItem] = useState<{
    kind: 'formula' | 'image';
    html?: string;
    assetUrl?: string;
    alt?: string;
    latex?: string;
  } | null>(null);

  const openZoom = (item: NonNullable<typeof zoomItem>) => {
    setZoomScale(1);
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
    setZoomScale(1);
  };

  if (!blocks || blocks.length === 0) return null;

  return (
    <>
      <div className={`leading-relaxed text-slate-800 max-w-full ${className}`}>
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
            if (blk.bold)
              content = <strong className="font-semibold text-slate-900">{content}</strong>;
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
                onEditFormula={
                  onEditFormulaAtIndex ? () => onEditFormulaAtIndex(idx, blk) : undefined
                }
              />
            );
          }

          if (blk.type === 'image') {
            return (
              <ExamFigure
                key={idx}
                assetId={blk.assetId}
                externalUrl={blk.externalUrl}
                alt={blk.alt}
                caption={blk.caption}
                hintWidth={blk.width}
                hintHeight={blk.height}
                onZoom={(assetUrl, altText) =>
                  openZoom({ kind: 'image', assetUrl, alt: altText })
                }
                onImageLoadError={onImageLoadError}
              />
            );
          }

          if (blk.type === 'tikz') {
            return (
              <TikzFigure
                key={idx}
                code={blk.code}
                caption={blk.caption}
                fallbackAssetId={blk.fallbackAssetId}
                onZoom={(assetUrl, altText) =>
                  openZoom({ kind: 'image', assetUrl, alt: altText })
                }
                onEditTikz={
                  onEditTikzAtIndex ? () => onEditTikzAtIndex(idx, blk) : undefined
                }
                onImageLoadError={onImageLoadError}
              />
            );
          }

          if (blk.type === 'table') {
            return (
              <div
                key={idx}
                tabIndex={0}
                role="region"
                aria-label="Bảng dữ liệu trong câu hỏi"
                className="table-region my-3 max-w-full overflow-x-auto rounded-xl border border-slate-300 bg-white shadow-2xs"
              >
                <table className="min-w-full border-collapse text-sm">
                  <tbody>
                    {blk.rows.map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100/80' : 'bg-white'}>
                        {row.map((cell, cIdx) => {
                          const isHead = Boolean(cell.isHeader || rIdx === 0);
                          const Tag = isHead ? 'th' : 'td';
                          return (
                            <Tag
                              key={cIdx}
                              colSpan={cell.colspan || 1}
                              rowSpan={cell.rowspan || 1}
                              className={`border border-slate-300 px-3 py-2 align-middle ${
                                isHead ? 'font-bold text-slate-900 text-center' : 'text-slate-800'
                              }`}
                            >
                              <RichBlocks blocks={cell.blocks} />
                            </Tag>
                          );
                        })}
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

      {/* Fullscreen-capable native modal dialog for zooming figures & formulas on mobile and desktop */}
      <dialog
        ref={dialogRef}
        aria-labelledby="zoom-modal-title"
        onClose={() => {
          setZoomItem(null);
          setZoomScale(1);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            closeZoom();
          }
        }}
        className="m-auto w-[96vw] max-w-5xl max-h-[94dvh] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 bg-white sticky top-0 z-10">
          <h1 id="zoom-modal-title" className="text-sm sm:text-base font-bold text-slate-900">
            {zoomItem?.kind === 'formula'
              ? 'Phóng to công thức Toán'
              : 'Xem hình vẽ toàn màn hình'}
          </h1>

          <div className="flex items-center gap-1.5">
            {zoomItem?.assetUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => setZoomScale((s) => Math.max(0.5, Number((s - 0.25).toFixed(2))))}
                  aria-label="Thu nhỏ hình"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale(1)}
                  aria-label="Đặt lại kích thước 100%"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {Math.round(zoomScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))))}
                  aria-label="Phóng lớn thêm"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={closeZoom}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              Đóng
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-auto max-h-[calc(94dvh-60px)] flex items-center justify-center bg-slate-100/80">
          {zoomItem?.html ? (
            <div
              className="text-2xl sm:text-3xl py-6 px-5 overflow-x-auto max-w-full bg-white rounded-xl border border-slate-200 shadow-xs"
              dangerouslySetInnerHTML={{ __html: zoomItem.html }}
            />
          ) : null}
          {zoomItem?.assetUrl ? (
            <div className="overflow-auto max-w-full bg-white p-3 sm:p-5 rounded-xl border border-slate-200 shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomItem.assetUrl}
                alt={zoomItem.alt || 'Hình phóng to'}
                style={{
                  transform: `scale(${zoomScale})`,
                  transformOrigin: 'top left',
                }}
                className="max-w-full h-auto object-contain transition-transform"
              />
            </div>
          ) : null}
        </div>
      </dialog>
    </>
  );
}

export function BrokenImageAlertBanner({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div
      role="alert"
      className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 flex items-start gap-3 text-rose-950"
    >
      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
      <div className="text-xs sm:text-sm">
        <strong>Cảnh báo kiểm tra hình vẽ trước khi công khai:</strong> Phát hiện{' '}
        <strong>{count}</strong> hình vẽ không tải được trên trình duyệt. Giáo viên vui lòng bấm{' '}
        <strong>Sửa câu hỏi</strong> để thay thế ảnh mới trước khi công khai đề cho học sinh.
      </div>
    </div>
  );
}
