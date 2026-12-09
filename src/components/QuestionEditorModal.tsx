'use client';

import { ArrowDown, ArrowUp, Check, Plus, Trash2, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { ChoiceItem, ContentBlock, SubStatementItem } from '@/lib/types';
import { BlockListEditor } from './BlockListEditor';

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
  const [draft, setDraft] = useState<EditableAdminQuestion | null>(null);
  const [shortAnswersText, setShortAnswersText] = useState('');

  useEffect(() => {
    if (!open || !question) {
      if (dialogRef.current?.open) dialogRef.current.close();
      return;
    }

    const cloned: EditableAdminQuestion = JSON.parse(JSON.stringify(question));
    // Ensure 4 choices if multiple_choice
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

    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  }, [open, question]);

  if (!open || !draft) return null;

  const handleTypeChange = (nextType: string) => {
    const updated = { ...draft, questionType: nextType };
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
    const finalQuestion: EditableAdminQuestion = {
      ...draft,
      needsReview: false,
      reviewNote: null,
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
      className="m-auto w-[96vw] max-w-4xl max-h-[94dvh] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
        <h2 id="q-editor-title" className="text-base sm:text-lg font-bold text-slate-900">
          Sửa câu hỏi & Đáp án — {draft.questionLabel}
        </h2>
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

        {/* Question Stem & Attached Figures */}
        <BlockListEditor
          label="Nội dung đề bài, Công thức Toán & Hình vẽ gắn với câu:"
          blocks={draft.stemBlocks}
          examVersionId={examVersionId}
          onChange={(stemBlocks) => setDraft({ ...draft, stemBlocks })}
        />

        {/* Type-specific Options & Answer Keys */}
        {draft.questionType === 'multiple_choice' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Các phương án trả lời & Chọn đáp án đúng:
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
                Các ý nhỏ a), b), c), d) — Sửa nội dung, đổi thứ tự ý & chọn Đúng/Sai:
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

        {/* Rubric / Detailed Solution */}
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
