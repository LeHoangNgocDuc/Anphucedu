'use client';

import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardPaste,
  Compass,
  FileText,
  Layers,
  Link2,
  Loader2,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  parseRawTextIntoFullQuestion,
  serializeFullQuestionToRawText,
} from '@/lib/question-raw-serializer';
import type { ChoiceItem, ContentBlock, SubStatementItem } from '@/lib/types';
import { BlockListEditor } from './BlockListEditor';
import { RichBlocks } from './RichBlocks';

export interface EditableAdminQuestion {
  id: string;
  sectionId: string;
  groupId: string | null;
  questionNumber: number;
  sectionQuestionNumber: number;
  questionLabel: string;
  questionType: string;
  points: number;
  isRequired: boolean;
  stemBlocks: ContentBlock[];
  choices: ChoiceItem[];
  statements: SubStatementItem[];
  answerHint: string | null;
  needsReview: boolean;
  reviewNote: string | null;
  answerKey: {
    correctChoice?: string | null;
    trueFalseKeys?: Record<string, boolean> | null;
    acceptedShortAnswers?: string[] | null;
    rubricBlocks: ContentBlock[];
  };
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];
const STATEMENT_LABELS = ['a', 'b', 'c', 'd'];

export function QuestionEditorModal({
  open,
  question,
  examVersionId,
  availableGroups,
  onSave,
  onClose,
}: {
  open: boolean;
  question: EditableAdminQuestion | null;
  examVersionId?: string | null;
  availableGroups: Array<{ id: string; title: string }>;
  onSave: (updated: EditableAdminQuestion) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const rawTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [editMode, setEditMode] = useState<'full_raw' | 'blocks'>('full_raw');
  const [draft, setDraft] = useState<EditableAdminQuestion | null>(null);
  const [rawText, setRawText] = useState('');
  const [shortAnswersText, setShortAnswersText] = useState('');
  const [pastingImg, setPastingImg] = useState(false);
  const [pasteNotice, setPasteNotice] = useState('');
  const [driveInputOpen, setDriveInputOpen] = useState(false);
  const [driveUrlInput, setDriveUrlInput] = useState('');

  useEffect(() => {
    if (!open || !question) {
      if (dialogRef.current?.open) dialogRef.current.close();
      return;
    }

    const cloned: EditableAdminQuestion = JSON.parse(JSON.stringify(question));
    if (cloned.questionType === 'multiple_choice' && cloned.choices.length === 0) {
      cloned.choices = CHOICE_LABELS.map((l) => ({
        label: l,
        blocks: [{ type: 'text', text: '' }],
      }));
    }
    if (cloned.questionType === 'true_false' && cloned.statements.length === 0) {
      cloned.statements = STATEMENT_LABELS.map((l) => ({
        label: l,
        blocks: [{ type: 'text', text: '' }],
      }));
    }

    setDraft(cloned);
    setShortAnswersText((cloned.answerKey.acceptedShortAnswers || []).join(' ; '));
    setRawText(serializeFullQuestionToRawText(cloned));
    setEditMode('full_raw');
    setPasteNotice('');
    setDriveInputOpen(false);
    setDriveUrlInput('');

    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  }, [open, question]);

  const liveParsedFromRaw = useMemo(() => {
    if (!draft) return null;
    if (editMode !== 'full_raw') return draft;
    return parseRawTextIntoFullQuestion(rawText, draft);
  }, [draft, editMode, rawText]);

  if (!open || !draft) return null;

  const switchMode = (nextMode: 'full_raw' | 'blocks') => {
    if (nextMode === editMode) return;
    if (editMode === 'full_raw') {
      const synced = parseRawTextIntoFullQuestion(rawText, draft);
      setDraft(synced);
      setShortAnswersText((synced.answerKey.acceptedShortAnswers || []).join(' ; '));
    } else {
      const withSa: EditableAdminQuestion = {
        ...draft,
        answerKey: {
          ...draft.answerKey,
          ...(draft.questionType === 'short_answer'
            ? {
                acceptedShortAnswers: shortAnswersText
                  .split(/[;|]/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              }
            : {}),
        },
      };
      setDraft(withSa);
      setRawText(serializeFullQuestionToRawText(withSa));
    }
    setEditMode(nextMode);
  };

  const insertSnippetAtCursor = (snippet: string) => {
    const el = rawTextareaRef.current;
    if (!el) {
      setRawText((prev) => `${prev}\n${snippet}`.trim());
      return;
    }
    const start = el.selectionStart ?? rawText.length;
    const end = el.selectionEnd ?? rawText.length;
    const before = rawText.slice(0, start);
    const after = rawText.slice(end);
    const nextVal = `${before}${snippet}${after}`;
    setRawText(nextVal);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const uploadPastedBlobIntoRawEditor = async (blobOrFile: Blob | File) => {
    setPasteNotice('');
    setPastingImg(true);
    try {
      const fd = new FormData();
      const fileObj =
        blobOrFile instanceof File
          ? blobOrFile
          : new File([blobOrFile], `pasted_${Date.now()}.png`, {
              type: blobOrFile.type || 'image/png',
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
        setPasteNotice(data.error || 'Không tải được ảnh vừa dán.');
        return;
      }
      insertSnippetAtCursor(`\n[IMAGE: ${data.assetId}]\n`);
      setPasteNotice('Đã dán và tải ảnh thành công vào đúng vị trí con trỏ!');
    } finally {
      setPastingImg(false);
    }
  };

  const handleRawTextareaPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) {
          e.preventDefault();
          await uploadPastedBlobIntoRawEditor(f);
          return;
        }
      }
    }
  };

  const handlePasteImageButtonInRaw = async () => {
    setPasteNotice('');
    if (!navigator.clipboard || !navigator.clipboard.read) {
      setPasteNotice('Hãy đặt con trỏ vào ô soạn thảo rồi nhấn Ctrl + V để dán ảnh trực tiếp.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          await uploadPastedBlobIntoRawEditor(blob);
          return;
        }
      }
      setPasteNotice('Chưa có ảnh trong bộ nhớ tạm. Hãy chụp màn hình (Win + Shift + S) hoặc Copy ảnh rồi bấm lại.');
    } catch {
      setPasteNotice('Hãy bấm chuột vào vị trí cần chèn trong ô văn bản rồi nhấn Ctrl + V.');
    }
  };

  const handleTypeChange = (nextType: string) => {
    const base = editMode === 'full_raw' ? parseRawTextIntoFullQuestion(rawText, draft) : draft;
    const updated = { ...base, questionType: nextType };
    if (nextType === 'multiple_choice' && updated.choices.length === 0) {
      updated.choices = CHOICE_LABELS.map((l) => ({
        label: l,
        blocks: [{ type: 'text', text: '' }],
      }));
    }
    if (nextType === 'true_false' && updated.statements.length === 0) {
      updated.statements = STATEMENT_LABELS.map((l) => ({
        label: l,
        blocks: [{ type: 'text', text: '' }],
      }));
    }
    setDraft(updated);
    if (editMode === 'full_raw') {
      setRawText(serializeFullQuestionToRawText(updated));
    }
  };

  const moveStatement = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.statements.length) return;
    const oldKeys = draft.answerKey.trueFalseKeys || {};
    const pairs = draft.statements.map((st) => ({
      blocks: st.blocks,
      ans: oldKeys[st.label],
    }));
    const tmp = pairs[idx];
    pairs[idx] = pairs[target];
    pairs[target] = tmp;

    const nextKeys: Record<string, boolean> = {};
    const nextStatements: SubStatementItem[] = pairs.map((p, i) => {
      const lbl = STATEMENT_LABELS[i] || String.fromCharCode(97 + i);
      if (typeof p.ans === 'boolean') nextKeys[lbl] = p.ans;
      return { label: lbl, blocks: p.blocks };
    });

    setDraft({
      ...draft,
      statements: nextStatements,
      answerKey: {
        ...draft.answerKey,
        trueFalseKeys: nextKeys,
      },
    });
  };

  const handleConfirmSave = () => {
    const sourceQuestion =
      editMode === 'full_raw'
        ? parseRawTextIntoFullQuestion(rawText, draft)
        : {
            ...draft,
            answerKey: {
              ...draft.answerKey,
              ...(draft.questionType === 'short_answer'
                ? {
                    acceptedShortAnswers: shortAnswersText
                      .split(/[;|]/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }
                : {}),
            },
          };

    const finalQuestion: EditableAdminQuestion = {
      ...sourceQuestion,
      needsReview: false,
      reviewNote: null,
    };
    onSave(finalQuestion);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="q-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[96vw] max-w-5xl max-h-[94dvh] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="q-editor-title" className="text-base sm:text-lg font-bold text-slate-900">
            Sửa câu hỏi &amp; Đáp án — {draft.questionLabel}
          </h2>

          {/* Chuyển đổi nhanh giữa Sửa nguyên cả câu & Sửa từng thành phần */}
          <div className="inline-flex rounded-xl border border-slate-300 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => switchMode('full_raw')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                editMode === 'full_raw'
                  ? 'bg-teal-600 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Sửa nguyên nội dung cả câu
            </button>
            <button
              type="button"
              onClick={() => switchMode('blocks')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                editMode === 'blocks'
                  ? 'bg-teal-600 text-white shadow-2xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Sửa từng thành phần
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
          Đóng
        </button>
      </div>

      <div className="p-5 space-y-5 overflow-y-auto max-h-[calc(94dvh-130px)]">
        {/* Question Metadata Row */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nhãn câu hiển thị
            </label>
            <input
              type="text"
              value={draft.questionLabel}
              onChange={(e) => setDraft({ ...draft, questionLabel: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Dạng câu hỏi
            </label>
            <select
              value={draft.questionType}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="multiple_choice">Trắc nghiệm 4 lựa chọn (A, B, C, D)</option>
              <option value="true_false">Trắc nghiệm Đúng / Sai (a, b, c, d)</option>
              <option value="short_answer">Trả lời ngắn (Điền đáp số)</option>
              <option value="essay">Tự luận</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Điểm của câu
            </label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="10"
              value={draft.points}
              onChange={(e) => setDraft({ ...draft, points: Number(e.target.value) || 0 })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nhóm câu / Hình dùng chung
            </label>
            <select
              value={draft.groupId || ''}
              onChange={(e) => setDraft({ ...draft, groupId: e.target.value || null })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">— Không thuộc nhóm chung —</option>
              {availableGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* CHẾ ĐỘ 1: SỬA NGUYÊN NỘI DUNG CẢ CÂU TRONG 1 Ô VĂN BẢN + XEM TRƯỚC   */}
        {/* ===================================================================== */}
        {editMode === 'full_raw' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="full-raw-q-textarea"
                  className="text-xs sm:text-sm font-bold text-slate-900"
                >
                  Toàn bộ nội dung câu hỏi (Đề bài, Công thức <code>$...$</code>, Bảng, Hình, Phương án &amp; Lời giải):
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pastingImg}
                    onClick={handlePasteImageButtonInRaw}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-400 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-950 hover:bg-indigo-100 cursor-pointer"
                  >
                    {pastingImg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ClipboardPaste className="w-3.5 h-3.5" />
                    )}
                    Dán ảnh (Ctrl+V)
                  </button>

                  <button
                    type="button"
                    onClick={() => setDriveInputOpen((o) => !o)}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-900 hover:bg-sky-100 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Link ảnh Drive
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      insertSnippetAtCursor(
                        `\n| Giá trị ($x$) | $1$ | $2$ | $3$ |\n| --- | --- | --- | --- |\n| Tần số ($n$) | $5$ | $8$ | $7$ |\n`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    + Mẫu Bảng
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      insertSnippetAtCursor(
                        `\n\\begin{tikzpicture}[scale=1.0]\n  \\coordinate (A) at (0, 2.5);\n  \\coordinate (B) at (-2, 0);\n  \\coordinate (C) at (2, 0);\n  \\draw[thick] (A) -- (B) -- (C) -- cycle;\n  \\tkzDrawPoints(A,B,C)\n  \\node[above] at (A) {$A$};\n  \\node[below left] at (B) {$B$};\n  \\node[below right] at (C) {$C$};\n\\end{tikzpicture}\n`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    + Hình TikZ
                  </button>
                </div>
              </div>

              {driveInputOpen ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-2.5">
                  <input
                    type="url"
                    value={driveUrlInput}
                    onChange={(e) => setDriveUrlInput(e.target.value)}
                    placeholder="Dán link chia sẻ ảnh Google Drive (https://drive.google.com/file/d/.../view)..."
                    className="flex-1 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!driveUrlInput.trim()) return;
                      insertSnippetAtCursor(`\n[IMAGE_URL: ${driveUrlInput.trim()}]\n`);
                      setDriveUrlInput('');
                      setDriveInputOpen(false);
                    }}
                    className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer"
                  >
                    Chèn vào câu hỏi
                  </button>
                </div>
              ) : null}

              {pasteNotice ? (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-950">
                  {pasteNotice}
                </div>
              ) : null}

              <textarea
                id="full-raw-q-textarea"
                ref={rawTextareaRef}
                rows={17}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                onPaste={handleRawTextareaPaste}
                spellCheck={false}
                placeholder="Nhập hoặc dán nguyên câu hỏi (kể cả công thức $...$, bảng |...|, phương án A. B. C. D., Đáp án: A, Lời giải:...). Nhấn Ctrl+V để dán ảnh chụp màn hình ngay tại con trỏ!"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/40 p-3.5 font-mono text-xs sm:text-sm leading-relaxed text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
              />

              <p className="text-[11px] text-slate-500 leading-relaxed">
                💡 <strong>Mẹo nhanh:</strong> Đặt con trỏ vào vị trí cần chèn hình rồi nhấn{' '}
                <strong>Ctrl + V</strong> để dán thẳng ảnh chụp màn hình. Gõ bảng bằng dấu sổ dọc{' '}
                <code>| Cột 1 | Cột 2 |</code> hoặc LaTeX <code>\begin&#123;tabular&#125;</code>; đặt{' '}
                <code>Đáp án: B</code> (trắc nghiệm), <code>a) [Đúng] ...</code> (đúng/sai),{' '}
                <code>Đáp số: 12,5</code> (trả lời ngắn) và <code>Lời giải:</code> ở cuối câu.
              </p>
            </div>

            {/* Cột phải: Xem trước trực tiếp toàn bộ câu hỏi */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="text-xs sm:text-sm font-bold text-teal-900">
                Xem trước trực tiếp câu hỏi sau khi sửa:
              </div>
              {liveParsedFromRaw ? (
                <div className="rounded-2xl border border-teal-200 bg-slate-50/70 p-4 space-y-3.5 max-h-[480px] overflow-y-auto">
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900">
                    <RichBlocks blocks={liveParsedFromRaw.stemBlocks} />
                  </div>

                  {liveParsedFromRaw.questionType === 'multiple_choice' ? (
                    <div className="grid grid-cols-1 gap-2">
                      {liveParsedFromRaw.choices.map((ch) => {
                        const isCorr = liveParsedFromRaw.answerKey.correctChoice === ch.label;
                        return (
                          <div
                            key={ch.label}
                            className={`rounded-xl border px-3 py-2 text-xs sm:text-sm ${
                              isCorr
                                ? 'border-emerald-500 bg-emerald-50 font-semibold'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <span className="font-bold text-teal-800 mr-1.5">{ch.label}.</span>
                            <RichBlocks blocks={ch.blocks} className="inline" />
                            {isCorr ? (
                              <span className="ml-2 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                Đáp án đúng
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {liveParsedFromRaw.questionType === 'true_false' ? (
                    <div className="space-y-1.5">
                      {liveParsedFromRaw.statements.map((st) => {
                        const kv = liveParsedFromRaw.answerKey.trueFalseKeys?.[st.label];
                        return (
                          <div
                            key={st.label}
                            className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm"
                          >
                            <div>
                              <span className="font-bold text-teal-800 mr-1">{st.label})</span>
                              <RichBlocks blocks={st.blocks} className="inline" />
                            </div>
                            <span
                              className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-bold ${
                                kv === true
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : kv === false
                                  ? 'bg-rose-100 text-rose-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {kv === true ? 'Đúng' : kv === false ? 'Sai' : 'Chưa gán [Đúng]/[Sai]'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {liveParsedFromRaw.questionType === 'short_answer' ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-900">
                      Đáp số chuẩn:{' '}
                      {(liveParsedFromRaw.answerKey.acceptedShortAnswers || []).join(' ; ') ||
                        '(Chưa điền Đáp số: ...)'}
                    </div>
                  ) : null}

                  {liveParsedFromRaw.answerKey.rubricBlocks.length > 0 ? (
                    <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-xs space-y-1">
                      <div className="font-bold text-teal-950">Lời giải / Hướng dẫn chấm:</div>
                      <RichBlocks blocks={liveParsedFromRaw.answerKey.rubricBlocks} />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          /* ===================================================================== */
          /* CHẾ ĐỘ 2: SỬA TỪNG THÀNH PHẦN CHI TIẾT                                */
          /* ===================================================================== */
          <>
            <BlockListEditor
              label="Nội dung đề bài, Công thức Toán, Bảng & Hình vẽ gắn với câu:"
              blocks={draft.stemBlocks}
              examVersionId={examVersionId}
              onChange={(stemBlocks) => setDraft({ ...draft, stemBlocks })}
            />

            {draft.questionType === 'multiple_choice' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Các phương án trả lời &amp; Chọn đáp án đúng:
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const nextLabel =
                        CHOICE_LABELS[draft.choices.length] ||
                        String.fromCharCode(65 + draft.choices.length);
                      setDraft({
                        ...draft,
                        choices: [
                          ...draft.choices,
                          { label: nextLabel, blocks: [{ type: 'text', text: '' }] },
                        ],
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm phương án
                  </button>
                </div>

                {draft.choices.map((ch, cIdx) => {
                  const isCorrect = draft.answerKey.correctChoice === ch.label;
                  return (
                    <div
                      key={cIdx}
                      className={`rounded-2xl border p-3.5 space-y-2 ${
                        isCorrect
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="mcq-correct-choice"
                            checked={isCorrect}
                            onChange={() =>
                              setDraft({
                                ...draft,
                                answerKey: { ...draft.answerKey, correctChoice: ch.label },
                              })
                            }
                            className="w-4 h-4 accent-emerald-600"
                          />
                          <span className="text-sm font-bold text-slate-900">
                            Phương án {ch.label}{' '}
                            {isCorrect ? (
                              <span className="text-emerald-700">(Đáp án đúng)</span>
                            ) : null}
                          </span>
                        </label>

                        {draft.choices.length > 2 ? (
                          <button
                            type="button"
                            onClick={() => {
                              const remaining = draft.choices
                                .filter((_, i) => i !== cIdx)
                                .map((item, idx2) => ({
                                  ...item,
                                  label: CHOICE_LABELS[idx2] || String.fromCharCode(65 + idx2),
                                }));
                              setDraft({ ...draft, choices: remaining });
                            }}
                            className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            Xóa phương án
                          </button>
                        ) : null}
                      </div>

                      <BlockListEditor
                        label={`Nội dung phương án ${ch.label}:`}
                        blocks={ch.blocks}
                        examVersionId={examVersionId}
                        compact
                        onChange={(nextBlocks) => {
                          const nextChoices = [...draft.choices];
                          nextChoices[cIdx] = { ...ch, blocks: nextBlocks };
                          setDraft({ ...draft, choices: nextChoices });
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ) : null}

            {draft.questionType === 'true_false' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Các ý nhỏ a), b), c), d) — Sửa nội dung, đổi thứ tự ý &amp; chọn Đúng/Sai:
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const lbl =
                        STATEMENT_LABELS[draft.statements.length] ||
                        String.fromCharCode(97 + draft.statements.length);
                      setDraft({
                        ...draft,
                        statements: [
                          ...draft.statements,
                          { label: lbl, blocks: [{ type: 'text', text: '' }] },
                        ],
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm ý nhỏ
                  </button>
                </div>

                {draft.statements.map((st, sIdx) => {
                  const currentAns = draft.answerKey.trueFalseKeys?.[st.label];
                  return (
                    <div
                      key={sIdx}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-teal-900">Ý {st.label})</span>

                        <div className="flex items-center gap-2">
                          <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50">
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  answerKey: {
                                    ...draft.answerKey,
                                    trueFalseKeys: {
                                      ...(draft.answerKey.trueFalseKeys || {}),
                                      [st.label]: true,
                                    },
                                  },
                                })
                              }
                              className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                                currentAns === true
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Đúng
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  answerKey: {
                                    ...draft.answerKey,
                                    trueFalseKeys: {
                                      ...(draft.answerKey.trueFalseKeys || {}),
                                      [st.label]: false,
                                    },
                                  },
                                })
                              }
                              className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                                currentAns === false
                                  ? 'bg-rose-600 text-white'
                                  : 'text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Sai
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={sIdx === 0}
                            title="Đưa ý này lên trên"
                            onClick={() => moveStatement(sIdx, -1)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={sIdx === draft.statements.length - 1}
                            title="Đưa ý này xuống dưới"
                            onClick={() => moveStatement(sIdx, 1)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {draft.statements.length > 2 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const remaining = draft.statements
                                  .filter((_, i) => i !== sIdx)
                                  .map((it, idx2) => ({
                                    ...it,
                                    label: STATEMENT_LABELS[idx2] || String.fromCharCode(97 + idx2),
                                  }));
                                setDraft({ ...draft, statements: remaining });
                              }}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <BlockListEditor
                        label={`Nội dung ý ${st.label}):`}
                        blocks={st.blocks}
                        examVersionId={examVersionId}
                        compact
                        onChange={(nextBlocks) => {
                          const nextSts = [...draft.statements];
                          nextSts[sIdx] = { ...st, blocks: nextBlocks };
                          setDraft({ ...draft, statements: nextSts });
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ) : null}

            {draft.questionType === 'short_answer' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-teal-200 bg-teal-50/40 p-4">
                <div>
                  <label className="block text-xs font-bold text-teal-950 mb-1">
                    Đáp số chuẩn (ngăn cách nhiều cách viết bằng dấu chấm phẩy &ldquo;;&rdquo;)
                  </label>
                  <input
                    type="text"
                    value={shortAnswersText}
                    onChange={(e) => setShortAnswersText(e.target.value)}
                    placeholder="Ví dụ: -63 hoặc 0,8 ; 4/5"
                    className="w-full rounded-xl border border-teal-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Gợi ý định dạng hiển thị cho học sinh
                  </label>
                  <input
                    type="text"
                    value={draft.answerHint || ''}
                    onChange={(e) =>
                      setDraft({ ...draft, answerHint: e.target.value || null })
                    }
                    placeholder="Chỉ điền số kết quả..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            ) : null}

            <BlockListEditor
              label="Lời giải chi tiết / Hướng dẫn chấm (Chỉ giáo viên thấy trước khi nộp):"
              blocks={draft.answerKey.rubricBlocks || []}
              examVersionId={examVersionId}
              onChange={(rubricBlocks) =>
                setDraft({
                  ...draft,
                  answerKey: { ...draft.answerKey, rubricBlocks },
                })
              }
            />
          </>
        )}
      </div>

      <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          Hủy thay đổi câu này
        </button>
        <button
          type="button"
          onClick={handleConfirmSave}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
        >
          <Check className="w-4 h-4" />
          Áp dụng vào bản sửa đề
        </button>
      </div>
    </dialog>
  );
}
