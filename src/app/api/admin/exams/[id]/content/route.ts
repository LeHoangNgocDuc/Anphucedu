import { metric } from '@vercel/functions';
import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { bumpCatalogVersion, getDb, getSystemSettings, writeAuditLog } from '@/lib/db';
import { blocksToPlainText } from '@/lib/docx/parser';
import { sha256Hex } from '@/lib/storage';
import type {
  ChoiceItem,
  ContentBlock,
  ExamStatus,
  QuestionType,
  SubStatementItem,
} from '@/lib/types';

interface EditableSectionInput {
  id: string;
  partLabel: string;
  title: string;
  instructions: string;
  sharedStemBlocks: ContentBlock[];
  scoringRule: string;
  pointsPerQuestion?: number;
  totalPoints?: number;
  orderIndex?: number;
}

interface EditableGroupInput {
  id: string;
  sectionId: string;
  title: string;
  promptBlocks: ContentBlock[];
  orderIndex?: number;
}

interface EditableQuestionInput {
  id: string;
  sectionId: string;
  groupId: string | null;
  questionNumber: number;
  sectionQuestionNumber: number;
  questionLabel: string;
  questionType: QuestionType | string;
  points: number;
  isRequired: boolean;
  stemBlocks: ContentBlock[];
  choices: ChoiceItem[];
  statements: SubStatementItem[];
  answerHint: string | null;
  needsReview?: boolean;
  reviewNote?: string | null;
  answerKey: {
    correctChoice?: string | null;
    trueFalseKeys?: Record<string, boolean> | null;
    acceptedShortAnswers?: string[] | null;
    rubricBlocks: ContentBlock[];
  };
}

function collectAssetIdsFromBlocks(blocks: ContentBlock[], out: Set<string>) {
  for (const b of blocks) {
    if (b.type === 'image' && b.assetId) out.add(b.assetId);
    else if (b.type === 'formula' && b.assetId) out.add(b.assetId);
    else if (b.type === 'tikz' && b.fallbackAssetId) out.add(b.fallbackAssetId);
    else if (b.type === 'table') {
      for (const r of b.rows) {
        for (const c of r) collectAssetIdsFromBlocks(c.blocks, out);
      }
    }
  }
}

/**
 * Lưu chỉnh sửa nội dung đề, câu hỏi, công thức Toán, hình vẽ, đáp án và thứ tự câu.
 * Quy tắc bảo toàn lịch sử (Section 5 & Section 6 & Section 7):
 * - Nếu phiên bản đang sửa ĐÃ CÓ bài làm của học sinh (attemptCount > 0) hoặc giáo viên chọn tạo phiên bản mới:
 *   Hệ thống tự động tạo exam_versions mới (v+1) và trỏ current_version_id sang phiên bản mới.
 *   Toàn bộ bài làm, câu trả lời và điểm số cũ tiếp tục gắn với phiên bản cũ, không bị thay đổi hay mất dữ liệu.
 * - Nếu phiên bản đang sửa CHƯA CÓ học sinh nào làm (attemptCount === 0):
 *   Cho phép lưu nháp trực tiếp trên phiên bản hiện tại (hoặc tạo phiên bản mới nếu giáo viên chọn).
 */
export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = performance.now();
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const { id: examId } = await context.params;
  const db = await getDb();
  const settings = await getSystemSettings();
  const nowIso = new Date().toISOString();

  const body = (await req.json()) as {
    baseVersionId: string;
    forceNewVersion?: boolean;
    nextStatus?: ExamStatus;
    changeNote?: string;
    sections: EditableSectionInput[];
    groups: EditableGroupInput[];
    questions: EditableQuestionInput[];
  };

  if (!body.baseVersionId || !Array.isArray(body.sections) || !Array.isArray(body.questions)) {
    return NextResponse.json(
      { error: 'Thiếu dữ liệu phiên bản, danh sách phần hoặc câu hỏi.' },
      { status: 400 }
    );
  }

  if (body.questions.length === 0) {
    return NextResponse.json(
      { error: 'Đề phải có ít nhất 1 câu hỏi.' },
      { status: 400 }
    );
  }

  const [examRes, verRes] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM exams WHERE id = ? LIMIT 1`,
      args: [examId],
    }),
    db.execute({
      sql: `SELECT ev.*,
                   (SELECT COUNT(*) FROM exam_attempts ea WHERE ea.exam_version_id = ev.id) AS attempt_count
            FROM exam_versions ev
            WHERE ev.id = ? AND ev.exam_id = ?
            LIMIT 1`,
      args: [body.baseVersionId, examId],
    }),
  ]);

  if (examRes.rows.length === 0 || verRes.rows.length === 0) {
    return NextResponse.json(
      { error: 'Không tìm thấy đề hoặc phiên bản cần lưu.' },
      { status: 404 }
    );
  }

  const examRow = examRes.rows[0];
  const baseVersion = verRes.rows[0];
  const baseAttemptCount = Number(baseVersion.attempt_count || 0);

  // Must fork a new version whenever existing student attempts reference baseVersionId!
  const shouldCreateNewVersion = baseAttemptCount > 0 || Boolean(body.forceNewVersion);

  // Verify all referenced image/formula assets exist before allowing 'published'
  const referencedAssetIds = new Set<string>();
  for (const s of body.sections) collectAssetIdsFromBlocks(s.sharedStemBlocks || [], referencedAssetIds);
  for (const g of body.groups || []) collectAssetIdsFromBlocks(g.promptBlocks || [], referencedAssetIds);
  for (const q of body.questions) {
    collectAssetIdsFromBlocks(q.stemBlocks || [], referencedAssetIds);
    for (const c of q.choices || []) collectAssetIdsFromBlocks(c.blocks || [], referencedAssetIds);
    for (const st of q.statements || []) collectAssetIdsFromBlocks(st.blocks || [], referencedAssetIds);
    collectAssetIdsFromBlocks(q.answerKey?.rubricBlocks || [], referencedAssetIds);
  }

  if (body.nextStatus === 'published' && referencedAssetIds.size > 0) {
    const ids = Array.from(referencedAssetIds);
    const ph = ids.map(() => '?').join(',');
    const found = await db.execute({
      sql: `SELECT id FROM exam_assets WHERE id IN (${ph})`,
      args: ids,
    });
    const foundSet = new Set(found.rows.map((r) => String(r.id)));
    const missing = ids.filter((aid) => !foundSet.has(aid));
    if (missing.length > 0) {
      return NextResponse.json(
        {
          error: `Không thể công khai đề vì còn ${missing.length} hình vẽ/ảnh công thức bị thiếu. Vui lòng kiểm tra và thay ảnh trước.`,
        },
        { status: 400 }
      );
    }
  }

  const enableEssay = Number(examRow.enable_essay) === 1;
  const hasEssay = body.questions.some((q) => q.questionType === 'essay');
  const activeQuestions = enableEssay
    ? body.questions
    : body.questions.filter((q) => q.questionType !== 'essay');
  const totalPoints = Number(
    (activeQuestions.length > 0 ? activeQuestions : body.questions)
      .reduce((acc, q) => acc + (Number.isFinite(Number(q.points)) ? Number(q.points) : 0), 0)
      .toFixed(2)
  );

  // Compute fresh SHA-256 fingerprint for edited content so duplicate-file checks remain distinct
  const contentFingerprint = sha256Hex(
    Buffer.from(
      JSON.stringify({
        sections: body.sections,
        groups: body.groups,
        questions: body.questions,
        editedAt: nowIso,
      }),
      'utf8'
    )
  );

  let targetVersionId = String(baseVersion.id);
  let targetVersionNumber = Number(baseVersion.version_number);

  if (shouldCreateNewVersion) {
    const maxVRes = await db.execute({
      sql: `SELECT COALESCE(MAX(version_number), 0) AS max_v FROM exam_versions WHERE exam_id = ?`,
      args: [examId],
    });
    targetVersionNumber = Number(maxVRes.rows[0]?.max_v || 0) + 1;
    targetVersionId = crypto.randomUUID();

    const changeNote =
      body.changeNote?.trim() ||
      (baseAttemptCount > 0
        ? `Chỉnh sửa đề từ v${baseVersion.version_number} (tự tạo v${targetVersionNumber} để giữ nguyên ${baseAttemptCount} bài làm cũ)`
        : `Tạo phiên bản chỉnh sửa v${targetVersionNumber} từ v${baseVersion.version_number}`);

    await db.execute({
      sql: `INSERT INTO exam_versions
            (id, exam_id, version_number, content_sha256, source_filename, source_asset_id, total_questions, total_points, has_essay, parse_warnings_json, is_visible_to_students, change_note, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 1, ?, ?, ?)`,
      args: [
        targetVersionId,
        examId,
        targetVersionNumber,
        contentFingerprint,
        String(baseVersion.source_filename),
        baseVersion.source_asset_id ? String(baseVersion.source_asset_id) : null,
        body.questions.length,
        totalPoints,
        hasEssay ? 1 : 0,
        changeNote,
        teacher.username,
        nowIso,
      ],
    });
  } else {
    // Safe in-place update on an unattempted draft version
    await db.batch(
      [
        {
          sql: `DELETE FROM question_answer_keys WHERE exam_version_id = ?`,
          args: [targetVersionId],
        },
        {
          sql: `DELETE FROM question_components WHERE exam_version_id = ?`,
          args: [targetVersionId],
        },
        {
          sql: `DELETE FROM exam_questions WHERE exam_version_id = ?`,
          args: [targetVersionId],
        },
        {
          sql: `DELETE FROM exam_question_groups WHERE exam_version_id = ?`,
          args: [targetVersionId],
        },
        {
          sql: `DELETE FROM exam_sections WHERE exam_version_id = ?`,
          args: [targetVersionId],
        },
        {
          sql: `UPDATE exam_versions
                SET content_sha256 = ?, total_questions = ?, total_points = ?, has_essay = ?,
                    parse_warnings_json = '[]', change_note = ?
                WHERE id = ?`,
          args: [
            contentFingerprint,
            body.questions.length,
            totalPoints,
            hasEssay ? 1 : 0,
            body.changeNote?.trim() || `Đã chỉnh sửa trực tiếp trên v${targetVersionNumber}`,
            targetVersionId,
          ],
        },
      ],
      'write'
    );
  }

  // Write sections, groups, questions, searchable components, and answer keys
  const secIdMap = new Map<string, string>();
  for (let sIdx = 0; sIdx < body.sections.length; sIdx++) {
    const s = body.sections[sIdx];
    const newSecId = crypto.randomUUID();
    secIdMap.set(s.id, newSecId);

    const secQs = body.questions.filter((q) => q.sectionId === s.id);
    const secTotalPts = Number(
      secQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0).toFixed(2)
    );

    await db.execute({
      sql: `INSERT INTO exam_sections
            (id, exam_version_id, part_label, title, instructions, shared_stem_blocks_json, scoring_rule, points_per_question, total_points, order_index)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        newSecId,
        targetVersionId,
        s.partLabel || `PHẦN ${sIdx + 1}`,
        s.title || 'Phần câu hỏi',
        s.instructions || null,
        JSON.stringify(s.sharedStemBlocks || []),
        s.scoringRule || 'standard_mcq',
        Number(s.pointsPerQuestion || 0.25),
        secTotalPts,
        sIdx,
      ],
    });
  }

  const fallbackSectionId = Array.from(secIdMap.values())[0];

  const grpIdMap = new Map<string, string>();
  const groupsList = body.groups || [];
  for (let gIdx = 0; gIdx < groupsList.length; gIdx++) {
    const g = groupsList[gIdx];
    const newGrpId = crypto.randomUUID();
    grpIdMap.set(g.id, newGrpId);
    const mappedSecId = secIdMap.get(g.sectionId) || fallbackSectionId;

    await db.execute({
      sql: `INSERT INTO exam_question_groups
            (id, exam_version_id, section_id, title, prompt_blocks_json, order_index)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        newGrpId,
        targetVersionId,
        mappedSecId,
        g.title || 'Thông tin / Hình dùng chung cho nhóm câu',
        JSON.stringify(g.promptBlocks || []),
        gIdx,
      ],
    });
  }

  // Renumber questions cleanly in display order per section
  const secQuestionCounter = new Map<string, number>();
  for (let qIdx = 0; qIdx < body.questions.length; qIdx++) {
    const q = body.questions[qIdx];
    const newQId = crypto.randomUUID();
    const mappedSecId = secIdMap.get(q.sectionId) || fallbackSectionId;
    const mappedGrpId = q.groupId ? grpIdMap.get(q.groupId) || null : null;

    const secQNum = (secQuestionCounter.get(mappedSecId) || 0) + 1;
    secQuestionCounter.set(mappedSecId, secQNum);
    const globalQNum = qIdx + 1;
    const cleanLabel = q.questionLabel?.trim() || `Câu ${secQNum}`;

    await db.execute({
      sql: `INSERT INTO exam_questions
            (id, exam_version_id, section_id, group_id, question_number, section_question_number, question_label, question_type, points, order_index, is_required, stem_blocks_json, choices_json, statements_json, answer_hint, needs_review, review_note)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        newQId,
        targetVersionId,
        mappedSecId,
        mappedGrpId,
        globalQNum,
        secQNum,
        cleanLabel,
        q.questionType,
        Number(q.points) || 0.25,
        qIdx,
        q.isRequired !== false ? 1 : 0,
        JSON.stringify(q.stemBlocks || []),
        JSON.stringify(q.choices || []),
        JSON.stringify(q.statements || []),
        q.answerHint || null,
        q.needsReview ? 1 : 0,
        q.reviewNote || null,
      ],
    });

    // Rebuild searchable question_components
    let compOrder = 0;
    const compBatch: Array<{ sql: string; args: (string | number | null)[] }> = [];
    const pushComps = (
      blocks: ContentBlock[],
      role?: { kind: 'choice' | 'sub_item'; label: string }
    ) => {
      if (role) {
        compBatch.push({
          sql: `INSERT INTO question_components
                (id, question_id, exam_version_id, component_type, label, content_text, order_index)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [
            crypto.randomUUID(),
            newQId,
            targetVersionId,
            role.kind,
            role.label,
            blocksToPlainText(blocks),
            compOrder++,
          ],
        });
      }
      for (const blk of blocks) {
        if (blk.type === 'text' && blk.text.trim()) {
          compBatch.push({
            sql: `INSERT INTO question_components
                  (id, question_id, exam_version_id, component_type, label, content_text, order_index)
                  VALUES (?, ?, ?, 'text', ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              newQId,
              targetVersionId,
              role?.label || null,
              blk.text,
              compOrder++,
            ],
          });
        } else if (blk.type === 'formula') {
          compBatch.push({
            sql: `INSERT INTO question_components
                  (id, question_id, exam_version_id, component_type, label, latex, asset_id, order_index)
                  VALUES (?, ?, ?, 'formula', ?, ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              newQId,
              targetVersionId,
              role?.label || null,
              blk.latex || null,
              blk.assetId || null,
              compOrder++,
            ],
          });
        } else if (blk.type === 'image') {
          compBatch.push({
            sql: `INSERT INTO question_components
                  (id, question_id, exam_version_id, component_type, label, asset_id, content_text, order_index)
                  VALUES (?, ?, ?, 'image', ?, ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              newQId,
              targetVersionId,
              role?.label || null,
              blk.assetId,
              blk.alt || null,
              compOrder++,
            ],
          });
        } else if (blk.type === 'tikz') {
          compBatch.push({
            sql: `INSERT INTO question_components
                  (id, question_id, exam_version_id, component_type, label, latex, asset_id, content_text, order_index)
                  VALUES (?, ?, ?, 'tikz', ?, ?, ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              newQId,
              targetVersionId,
              role?.label || null,
              blk.code,
              blk.fallbackAssetId || null,
              blk.caption || null,
              compOrder++,
            ],
          });
        } else if (blk.type === 'table') {
          compBatch.push({
            sql: `INSERT INTO question_components
                  (id, question_id, exam_version_id, component_type, label, content_text, table_json, order_index)
                  VALUES (?, ?, ?, 'table', ?, ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              newQId,
              targetVersionId,
              role?.label || null,
              blocksToPlainText([blk]),
              JSON.stringify(blk.rows),
              compOrder++,
            ],
          });
        }
      }
    };

    pushComps(q.stemBlocks || []);
    for (const ch of q.choices || []) {
      pushComps(ch.blocks || [], { kind: 'choice', label: ch.label });
    }
    for (const st of q.statements || []) {
      pushComps(st.blocks || [], { kind: 'sub_item', label: st.label });
    }
    if (compBatch.length > 0) {
      await db.batch(compBatch, 'write');
    }

    await db.execute({
      sql: `INSERT INTO question_answer_keys
            (id, question_id, exam_version_id, correct_choice, true_false_keys_json, accepted_short_answers_json, normalization_rule_json, rubric_blocks_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        newQId,
        targetVersionId,
        q.answerKey?.correctChoice || null,
        q.answerKey?.trueFalseKeys ? JSON.stringify(q.answerKey.trueFalseKeys) : null,
        q.answerKey?.acceptedShortAnswers
          ? JSON.stringify(q.answerKey.acceptedShortAnswers)
          : null,
        JSON.stringify(settings.shortAnswerRules),
        JSON.stringify(q.answerKey?.rubricBlocks || []),
        nowIso,
      ],
    });
  }

  // Link any newly uploaded assets (exam_version_id IS NULL) to targetVersionId
  if (referencedAssetIds.size > 0) {
    const ids = Array.from(referencedAssetIds);
    const ph = ids.map(() => '?').join(',');
    await db.execute({
      sql: `UPDATE exam_assets SET exam_version_id = ? WHERE id IN (${ph}) AND exam_version_id IS NULL`,
      args: [targetVersionId, ...ids],
    });
  }

  const resultingStatus: ExamStatus =
    body.nextStatus || (String(examRow.status) as ExamStatus);

  await db.execute({
    sql: `UPDATE exams
          SET current_version_id = ?, active_version_number = ?, status = ?, updated_at = ?
          WHERE id = ?`,
    args: [targetVersionId, targetVersionNumber, resultingStatus, nowIso, examId],
  });

  await writeAuditLog({
    action: shouldCreateNewVersion ? 'create_edited_version' : 'edit_exam_content',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'exam',
    targetId: examId,
    summary: shouldCreateNewVersion
      ? `Sửa nội dung đề "${examRow.title}" và tạo phiên bản mới v${targetVersionNumber} (bảo toàn ${baseAttemptCount} bài làm cũ)`
      : `Lưu chỉnh sửa nội dung đề "${examRow.title}" (v${targetVersionNumber})`,
    details: {
      baseVersionId: body.baseVersionId,
      targetVersionId,
      targetVersionNumber,
      baseAttemptCount,
      questionCount: body.questions.length,
      totalPoints,
      resultingStatus,
    },
  });

  metric('exams.content_saved', 1, {
    versioned: shouldCreateNewVersion ? 'new_version' : 'in_place',
  });
  metric('exams.content_save_latency_ms', performance.now() - startedAt);
  await bumpCatalogVersion();

  return NextResponse.json({
    ok: true,
    createdNewVersion: shouldCreateNewVersion,
    preservedAttemptCount: baseAttemptCount,
    versionId: targetVersionId,
    versionNumber: targetVersionNumber,
    status: resultingStatus,
    totalPoints,
  });
}
