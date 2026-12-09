import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { getDb, writeAuditLog } from '@/lib/db';
import type { ContentBlock, ExamStatus, ParseWarning, ShortAnswerConfig } from '@/lib/types';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await getDb();

  const examRes = await db.execute({
    sql: `SELECT * FROM exams WHERE id = ? LIMIT 1`,
    args: [id],
  });
  if (examRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy đề trong ngân hàng.' }, { status: 404 });
  }
  const exam = examRes.rows[0];

  const versionsRes = await db.execute({
    sql: `SELECT ev.*,
                 (SELECT COUNT(*) FROM exam_attempts ea WHERE ea.exam_version_id = ev.id AND ea.status != 'in_progress') AS attempt_count
          FROM exam_versions ev
          WHERE ev.exam_id = ?
          ORDER BY ev.version_number DESC`,
    args: [id],
  });

  const requestedVersionId =
    req.nextUrl.searchParams.get('versionId') ||
    (exam.current_version_id ? String(exam.current_version_id) : null) ||
    (versionsRes.rows[0]?.id ? String(versionsRes.rows[0].id) : null);

  if (!requestedVersionId) {
    return NextResponse.json({ error: 'Đề chưa có phiên bản dữ liệu.' }, { status: 404 });
  }

  const [sectionsRes, groupsRes, questionsRes, keysRes, assetsRes] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM exam_sections WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [requestedVersionId],
    }),
    db.execute({
      sql: `SELECT * FROM exam_question_groups WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [requestedVersionId],
    }),
    db.execute({
      sql: `SELECT * FROM exam_questions WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [requestedVersionId],
    }),
    db.execute({
      sql: `SELECT * FROM question_answer_keys WHERE exam_version_id = ?`,
      args: [requestedVersionId],
    }),
    db.execute({
      sql: `SELECT * FROM exam_assets WHERE exam_version_id = ?`,
      args: [requestedVersionId],
    }),
  ]);

  const keyByQId = new Map<string, Record<string, unknown>>();
  for (const k of keysRes.rows) {
    keyByQId.set(String(k.question_id), {
      correctChoice: k.correct_choice ? String(k.correct_choice) : null,
      trueFalseKeys: k.true_false_keys_json ? JSON.parse(String(k.true_false_keys_json)) : null,
      acceptedShortAnswers: k.accepted_short_answers_json
        ? JSON.parse(String(k.accepted_short_answers_json))
        : null,
      rubricBlocks: JSON.parse(String(k.rubric_blocks_json || '[]')),
    });
  }

  const activeVersionRow =
    versionsRes.rows.find((v) => String(v.id) === requestedVersionId) || versionsRes.rows[0];

  const unassignedAssets = assetsRes.rows.filter(
    (a) => String(a.asset_type) === 'unassigned_image' && !a.linked_question_id && !a.linked_group_id
  );

  return NextResponse.json({
    exam: {
      id: String(exam.id),
      examCode: String(exam.exam_code),
      title: String(exam.title),
      subject: String(exam.subject),
      grade: String(exam.grade),
      semester: String(exam.semester),
      topic: String(exam.topic),
      durationMinutes: Number(exam.duration_minutes),
      status: String(exam.status),
      currentVersionId: exam.current_version_id ? String(exam.current_version_id) : null,
      activeVersionNumber: Number(exam.active_version_number || 1),
      allowRetake: Number(exam.allow_retake) === 1,
      enableEssay: Number(exam.enable_essay) === 1,
      scoreReleaseMode: String(exam.score_release_mode),
      scoresReleased: Number(exam.scores_released) === 1,
      openAt: exam.open_at ? String(exam.open_at) : null,
      closeAt: exam.close_at ? String(exam.close_at) : null,
      shortAnswerConfig: JSON.parse(String(exam.short_answer_config_json || '{}')),
      schoolHeader: exam.school_header ? String(exam.school_header) : null,
      teacherNote: exam.teacher_note ? String(exam.teacher_note) : null,
      createdAt: String(exam.created_at),
      updatedAt: String(exam.updated_at),
    },
    selectedVersion: {
      id: String(activeVersionRow.id),
      versionNumber: Number(activeVersionRow.version_number),
      contentSha256: String(activeVersionRow.content_sha256),
      sourceFilename: String(activeVersionRow.source_filename),
      sourceAssetId: activeVersionRow.source_asset_id
        ? String(activeVersionRow.source_asset_id)
        : null,
      totalQuestions: Number(activeVersionRow.total_questions),
      totalPoints: Number(activeVersionRow.total_points),
      hasEssay: Number(activeVersionRow.has_essay) === 1,
      warnings: JSON.parse(String(activeVersionRow.parse_warnings_json || '[]')),
      isVisibleToStudents: Number(activeVersionRow.is_visible_to_students) === 1,
      changeNote: activeVersionRow.change_note ? String(activeVersionRow.change_note) : null,
      createdAt: String(activeVersionRow.created_at),
    },
    versions: versionsRes.rows.map((v) => ({
      id: String(v.id),
      versionNumber: Number(v.version_number),
      sourceFilename: String(v.source_filename),
      sourceAssetId: v.source_asset_id ? String(v.source_asset_id) : null,
      totalQuestions: Number(v.total_questions),
      totalPoints: Number(v.total_points),
      warningCount: (JSON.parse(String(v.parse_warnings_json || '[]')) as unknown[]).length,
      isVisibleToStudents: Number(v.is_visible_to_students) === 1,
      attemptCount: Number(v.attempt_count || 0),
      changeNote: v.change_note ? String(v.change_note) : null,
      createdAt: String(v.created_at),
    })),
    sections: sectionsRes.rows.map((s) => ({
      id: String(s.id),
      partLabel: String(s.part_label),
      title: String(s.title),
      instructions: s.instructions ? String(s.instructions) : '',
      sharedStemBlocks: JSON.parse(String(s.shared_stem_blocks_json || '[]')),
      scoringRule: String(s.scoring_rule),
      pointsPerQuestion: Number(s.points_per_question),
      totalPoints: Number(s.total_points),
      orderIndex: Number(s.order_index),
    })),
    groups: groupsRes.rows.map((g) => ({
      id: String(g.id),
      sectionId: String(g.section_id),
      title: g.title ? String(g.title) : '',
      promptBlocks: JSON.parse(String(g.prompt_blocks_json || '[]')),
      orderIndex: Number(g.order_index),
    })),
    questions: questionsRes.rows.map((q) => ({
      id: String(q.id),
      sectionId: String(q.section_id),
      groupId: q.group_id ? String(q.group_id) : null,
      questionNumber: Number(q.question_number),
      sectionQuestionNumber: Number(q.section_question_number),
      questionLabel: String(q.question_label),
      questionType: String(q.question_type),
      points: Number(q.points),
      orderIndex: Number(q.order_index),
      isRequired: Number(q.is_required) === 1,
      stemBlocks: JSON.parse(String(q.stem_blocks_json || '[]')),
      choices: JSON.parse(String(q.choices_json || '[]')),
      statements: JSON.parse(String(q.statements_json || '[]')),
      answerHint: q.answer_hint ? String(q.answer_hint) : null,
      needsReview: Number(q.needs_review) === 1,
      reviewNote: q.review_note ? String(q.review_note) : null,
      answerKey: keyByQId.get(String(q.id)) || { rubricBlocks: [] },
    })),
    unassignedAssets: unassignedAssets.map((a) => ({
      id: String(a.id),
      originalName: String(a.original_name),
      url: `/api/assets/${String(a.id)}`,
    })),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const body = (await req.json()) as Record<string, unknown>;
  const now = new Date().toISOString();

  const examRes = await db.execute({
    sql: `SELECT * FROM exams WHERE id = ? LIMIT 1`,
    args: [id],
  });
  if (examRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy đề.' }, { status: 404 });
  }
  const exam = examRes.rows[0];

  // Action 1: Switch / Rollback active version (Section 7)
  if (body.action === 'switch_version') {
    const versionId = String(body.versionId || '');
    const verRes = await db.execute({
      sql: `SELECT * FROM exam_versions WHERE id = ? AND exam_id = ? LIMIT 1`,
      args: [versionId, id],
    });
    if (verRes.rows.length === 0) {
      return NextResponse.json({ error: 'Không tìm thấy phiên bản này.' }, { status: 404 });
    }
    const ver = verRes.rows[0];
    await db.execute({
      sql: `UPDATE exams SET current_version_id = ?, active_version_number = ?, updated_at = ? WHERE id = ?`,
      args: [versionId, Number(ver.version_number), now, id],
    });
    await writeAuditLog({
      action: 'rollback_version',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: id,
      summary: `Chuyển phiên bản đang dùng của đề "${exam.title}" sang v${ver.version_number}`,
    });
    return NextResponse.json({ ok: true });
  }

  // Action 2: Toggle student visibility of an old version
  if (body.action === 'toggle_version_visibility') {
    const versionId = String(body.versionId || '');
    const visible = Boolean(body.isVisible) ? 1 : 0;
    await db.execute({
      sql: `UPDATE exam_versions SET is_visible_to_students = ? WHERE id = ? AND exam_id = ?`,
      args: [visible, versionId, id],
    });
    return NextResponse.json({ ok: true });
  }

  // Action 3: Link an unassigned image to a specific question (Section 5.2)
  if (body.action === 'link_asset_to_question') {
    const assetId = String(body.assetId || '');
    const questionId = String(body.questionId || '');
    const qRes = await db.execute({
      sql: `SELECT * FROM exam_questions WHERE id = ? LIMIT 1`,
      args: [questionId],
    });
    if (qRes.rows.length === 0) {
      return NextResponse.json({ error: 'Không tìm thấy câu hỏi cần gắn hình.' }, { status: 404 });
    }
    const qRow = qRes.rows[0];
    const stemBlocks: ContentBlock[] = JSON.parse(String(qRow.stem_blocks_json || '[]'));
    stemBlocks.push({
      type: 'image',
      assetId,
      alt: 'Hình minh họa giáo viên gắn bổ sung',
    });
    await db.execute({
      sql: `UPDATE exam_questions SET stem_blocks_json = ?, needs_review = 0 WHERE id = ?`,
      args: [JSON.stringify(stemBlocks), questionId],
    });
    await db.execute({
      sql: `UPDATE exam_assets SET asset_type = 'question_image', linked_question_id = ? WHERE id = ?`,
      args: [questionId, assetId],
    });

    // Clear UNASSIGNED_IMAGE warning for this assetId on version
    const verId = String(qRow.exam_version_id);
    const vRes = await db.execute({
      sql: `SELECT parse_warnings_json FROM exam_versions WHERE id = ?`,
      args: [verId],
    });
    if (vRes.rows.length > 0) {
      const warns = (
        JSON.parse(String(vRes.rows[0].parse_warnings_json || '[]')) as ParseWarning[]
      ).filter((w) => w.assetId !== assetId);
      await db.execute({
        sql: `UPDATE exam_versions SET parse_warnings_json = ? WHERE id = ?`,
        args: [JSON.stringify(warns), verId],
      });
    }

    await writeAuditLog({
      action: 'link_asset',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: id,
      summary: `Gắn hình minh họa vào ${qRow.question_label} của đề "${exam.title}"`,
    });
    return NextResponse.json({ ok: true });
  }

  // Action 4: Update answer key / mark question verified by teacher
  if (body.action === 'verify_question_key') {
    const questionId = String(body.questionId || '');
    const correctChoice = body.correctChoice ? String(body.correctChoice).toUpperCase() : null;
    const trueFalseKeys = body.trueFalseKeys || null;
    const acceptedShortAnswers = Array.isArray(body.acceptedShortAnswers)
      ? body.acceptedShortAnswers.map(String).filter(Boolean)
      : null;

    await db.execute({
      sql: `UPDATE question_answer_keys
            SET correct_choice = COALESCE(?, correct_choice),
                true_false_keys_json = COALESCE(?, true_false_keys_json),
                accepted_short_answers_json = COALESCE(?, accepted_short_answers_json),
                updated_at = ?
            WHERE question_id = ?`,
      args: [
        correctChoice,
        trueFalseKeys ? JSON.stringify(trueFalseKeys) : null,
        acceptedShortAnswers ? JSON.stringify(acceptedShortAnswers) : null,
        now,
        questionId,
      ],
    });
    await db.execute({
      sql: `UPDATE exam_questions SET needs_review = 0, review_note = 'Đã được giáo viên kiểm tra xác nhận' WHERE id = ?`,
      args: [questionId],
    });

    await writeAuditLog({
      action: 'verify_question_key',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'question',
      targetId: questionId,
      summary: `Giáo viên xác nhận đáp án câu hỏi trong đề "${exam.title}"`,
    });
    return NextResponse.json({ ok: true });
  }

  // Action 5: Acknowledge & clear version review warnings after teacher inspection
  if (body.action === 'approve_review_and_publish') {
    const versionId = String(body.versionId || exam.current_version_id || '');
    await db.execute({
      sql: `UPDATE exam_questions SET needs_review = 0 WHERE exam_version_id = ?`,
      args: [versionId],
    });
    await db.execute({
      sql: `UPDATE exams SET status = 'published', updated_at = ? WHERE id = ?`,
      args: [now, id],
    });
    await writeAuditLog({
      action: 'publish_exam',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: id,
      summary: `Giáo viên đã kiểm tra và công khai đề "${exam.title}"`,
    });
    return NextResponse.json({ ok: true });
  }

  // Standard Metadata & Configuration Update (does NOT alter question content!)
  const nextTitle = body.title !== undefined ? String(body.title).trim() : String(exam.title);
  const nextGrade = body.grade !== undefined ? String(body.grade).trim() : String(exam.grade);
  const nextSemester =
    body.semester !== undefined ? String(body.semester).trim() : String(exam.semester);
  const nextTopic = body.topic !== undefined ? String(body.topic).trim() : String(exam.topic);
  const nextDuration =
    body.durationMinutes !== undefined
      ? Math.max(5, Math.min(300, Number(body.durationMinutes)))
      : Number(exam.duration_minutes);
  const nextStatus =
    body.status !== undefined
      ? (String(body.status) as ExamStatus)
      : (String(exam.status) as ExamStatus);
  const nextAllowRetake =
    body.allowRetake !== undefined
      ? Boolean(body.allowRetake)
        ? 1
        : 0
      : Number(exam.allow_retake);
  const nextEnableEssay =
    body.enableEssay !== undefined
      ? Boolean(body.enableEssay)
        ? 1
        : 0
      : Number(exam.enable_essay);
  const nextReleaseMode =
    body.scoreReleaseMode !== undefined
      ? String(body.scoreReleaseMode)
      : String(exam.score_release_mode);
  const nextScoresReleased =
    body.scoresReleased !== undefined
      ? Boolean(body.scoresReleased)
        ? 1
        : 0
      : Number(exam.scores_released);
  const nextOpenAt =
    body.openAt !== undefined ? (body.openAt ? String(body.openAt) : null) : exam.open_at;
  const nextCloseAt =
    body.closeAt !== undefined ? (body.closeAt ? String(body.closeAt) : null) : exam.close_at;
  const nextSaConfig =
    body.shortAnswerConfig !== undefined
      ? JSON.stringify(body.shortAnswerConfig as ShortAnswerConfig)
      : String(exam.short_answer_config_json);

  await db.execute({
    sql: `UPDATE exams
          SET title = ?, grade = ?, semester = ?, topic = ?, duration_minutes = ?,
              status = ?, allow_retake = ?, enable_essay = ?, score_release_mode = ?,
              scores_released = ?, open_at = ?, close_at = ?, short_answer_config_json = ?,
              updated_at = ?
          WHERE id = ?`,
    args: [
      nextTitle,
      nextGrade,
      nextSemester,
      nextTopic,
      nextDuration,
      nextStatus,
      nextAllowRetake,
      nextEnableEssay,
      nextReleaseMode,
      nextScoresReleased,
      nextOpenAt ? String(nextOpenAt) : null,
      nextCloseAt ? String(nextCloseAt) : null,
      nextSaConfig,
      now,
      id,
    ],
  });

  await writeAuditLog({
    action: nextStatus !== String(exam.status) ? `status_${nextStatus}` : 'update_exam',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'exam',
    targetId: id,
    summary: `Cập nhật thông tin đề "${nextTitle}" (Trạng thái: ${nextStatus})`,
  });

  return NextResponse.json({ ok: true });
}
