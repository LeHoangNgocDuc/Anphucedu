import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getStudentSession, getTeacherSession } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { attemptId } = await context.params;
  const [studentSession, teacherSession, db] = await Promise.all([
    getStudentSession(),
    getTeacherSession(),
    getDb(),
  ]);

  const attRes = await db.execute({
    sql: `SELECT ea.*,
                 e.title AS exam_title,
                 e.exam_code,
                 e.grade,
                 e.semester,
                 e.topic,
                 e.duration_minutes,
                 e.enable_essay,
                 e.score_release_mode,
                 e.scores_released,
                 e.school_header
          FROM exam_attempts ea
          JOIN exams e ON e.id = ea.exam_id
          WHERE ea.id = ?
          LIMIT 1`,
    args: [attemptId],
  });

  if (attRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy bài làm.' }, { status: 404 });
  }

  const attempt = attRes.rows[0];
  const isOwnerStudent =
    studentSession && studentSession.studentId === String(attempt.student_id);
  const isTeacher = Boolean(teacherSession);

  if (!isOwnerStudent && !isTeacher) {
    return NextResponse.json(
      { error: 'Em không có quyền xem bài làm của học sinh khác.' },
      { status: 403 }
    );
  }

  const versionId = String(attempt.exam_version_id);
  const enableEssay = Number(attempt.enable_essay) === 1;
  const isSubmitted = String(attempt.status) !== 'in_progress';
  const canViewResultsAndKeys =
    isSubmitted &&
    (isTeacher ||
      String(attempt.score_release_mode) === 'immediate' ||
      Number(attempt.scores_released) === 1);

  const [sectionsRes, groupsRes, questionsRes, savedAnswersRes] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM exam_sections WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [versionId],
    }),
    db.execute({
      sql: `SELECT * FROM exam_question_groups WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [versionId],
    }),
    db.execute({
      sql: `SELECT * FROM exam_questions WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [versionId],
    }),
    db.execute({
      sql: `SELECT * FROM attempt_answers WHERE attempt_id = ?`,
      args: [attemptId],
    }),
  ]);

  // SECURITY GATE (Section 10):
  // NEVER query question_answer_keys while attempt is in_progress or before teacher releases scores!
  const answerKeyByQ = new Map<string, Record<string, unknown>>();
  let resultSummary: Record<string, unknown> | null = null;

  if (isSubmitted) {
    const resRow = await db.execute({
      sql: `SELECT * FROM exam_results WHERE attempt_id = ? LIMIT 1`,
      args: [attemptId],
    });
    if (resRow.rows.length > 0 && canViewResultsAndKeys) {
      const r = resRow.rows[0];
      resultSummary = {
        objectiveScore: Number(r.objective_score || 0),
        essayScore: Number(r.essay_score || 0),
        totalScore: Number(r.total_score || 0),
        maxScore: Number(r.max_score || 10),
        gradingStatus: String(r.grading_status),
        completedSeconds: Number(r.completed_seconds || 0),
      };
    }

    if (canViewResultsAndKeys) {
      const keysRes = await db.execute({
        sql: `SELECT * FROM question_answer_keys WHERE exam_version_id = ?`,
        args: [versionId],
      });
      for (const k of keysRes.rows) {
        answerKeyByQ.set(String(k.question_id), {
          correctChoice: k.correct_choice ? String(k.correct_choice) : null,
          trueFalseKeys: k.true_false_keys_json
            ? JSON.parse(String(k.true_false_keys_json))
            : null,
          acceptedShortAnswers: k.accepted_short_answers_json
            ? JSON.parse(String(k.accepted_short_answers_json))
            : null,
          rubricBlocks: JSON.parse(String(k.rubric_blocks_json || '[]')),
        });
      }
    }
  }

  const savedByQ = new Map<string, Record<string, unknown>>();
  for (const a of savedAnswersRes.rows) {
    savedByQ.set(String(a.question_id), {
      selectedChoice: a.selected_choice ? String(a.selected_choice) : null,
      trueFalseAnswers: a.true_false_answers_json
        ? JSON.parse(String(a.true_false_answers_json))
        : {},
      shortAnswerRaw: a.short_answer_raw ? String(a.short_answer_raw) : '',
      essayText: a.essay_text ? String(a.essay_text) : '',
      ...(canViewResultsAndKeys
        ? {
            isCorrect: a.is_correct === null ? null : Number(a.is_correct) === 1,
            earnedPoints: Number(a.earned_points || 0),
            teacherComment: a.teacher_comment ? String(a.teacher_comment) : '',
          }
        : {}),
    });
  }

  const visibleSections = sectionsRes.rows
    .filter((s) => enableEssay || String(s.scoring_rule) !== 'essay')
    .map((s) => ({
      id: String(s.id),
      partLabel: String(s.part_label),
      title: String(s.title),
      instructions: s.instructions ? String(s.instructions) : '',
      sharedStemBlocks: JSON.parse(String(s.shared_stem_blocks_json || '[]')),
      scoringRule: String(s.scoring_rule),
      orderIndex: Number(s.order_index),
    }));

  const visibleSectionIds = new Set(visibleSections.map((s) => s.id));

  const visibleQuestions = questionsRes.rows
    .filter(
      (q) =>
        visibleSectionIds.has(String(q.section_id)) &&
        (enableEssay || String(q.question_type) !== 'essay')
    )
    .map((q) => {
      const qId = String(q.id);
      return {
        id: qId,
        sectionId: String(q.section_id),
        groupId: q.group_id ? String(q.group_id) : null,
        questionNumber: Number(q.question_number),
        sectionQuestionNumber: Number(q.section_question_number),
        questionLabel: String(q.question_label),
        questionType: String(q.question_type),
        points: Number(q.points),
        isRequired: Number(q.is_required) === 1,
        stemBlocks: JSON.parse(String(q.stem_blocks_json || '[]')),
        choices: JSON.parse(String(q.choices_json || '[]')),
        statements: JSON.parse(String(q.statements_json || '[]')),
        answerHint: q.answer_hint ? String(q.answer_hint) : null,
        savedAnswer: savedByQ.get(qId) || null,
        ...(canViewResultsAndKeys ? { answerKey: answerKeyByQ.get(qId) || null } : {}),
      };
    });

  return NextResponse.json({
    attempt: {
      id: String(attempt.id),
      examId: String(attempt.exam_id),
      examCode: String(attempt.exam_code),
      examTitle: String(attempt.exam_title),
      grade: String(attempt.grade),
      semester: String(attempt.semester),
      topic: String(attempt.topic),
      schoolHeader: attempt.school_header ? String(attempt.school_header) : null,
      versionNumber: Number(attempt.version_number),
      attemptNumber: Number(attempt.attempt_number),
      studentCode: String(attempt.student_code),
      studentName: String(attempt.student_name),
      className: String(attempt.class_name),
      status: String(attempt.status),
      startedAt: String(attempt.started_at),
      submittedAt: attempt.submitted_at ? String(attempt.submitted_at) : null,
      expiresAt: String(attempt.expires_at),
      durationMinutes: Number(attempt.duration_minutes),
      lastSavedAt: String(attempt.last_saved_at),
      canViewResultsAndKeys,
    },
    resultSummary,
    sections: visibleSections,
    groups: groupsRes.rows
      .filter((g) => visibleSectionIds.has(String(g.section_id)))
      .map((g) => ({
        id: String(g.id),
        sectionId: String(g.section_id),
        title: g.title ? String(g.title) : '',
        promptBlocks: JSON.parse(String(g.prompt_blocks_json || '[]')),
      })),
    questions: visibleQuestions,
  });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { attemptId } = await context.params;
  const studentSession = await getStudentSession();
  if (!studentSession) {
    return NextResponse.json(
      { error: 'Phiên làm bài đã hết hạn. Vui lòng xác nhận lại Mã học sinh.' },
      { status: 401 }
    );
  }

  const db = await getDb();
  const attRes = await db.execute({
    sql: `SELECT * FROM exam_attempts WHERE id = ? LIMIT 1`,
    args: [attemptId],
  });
  if (attRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy bài làm.' }, { status: 404 });
  }
  const attempt = attRes.rows[0];
  if (String(attempt.student_id) !== studentSession.studentId) {
    return NextResponse.json(
      { error: 'Không có quyền ghi câu trả lời vào bài làm khác.' },
      { status: 403 }
    );
  }
  if (String(attempt.status) !== 'in_progress') {
    return NextResponse.json(
      { error: 'Bài làm này đã nộp, không thể sửa thêm.' },
      { status: 400 }
    );
  }

  const body = (await req.json()) as {
    answers?: Record<
      string,
      {
        selectedChoice?: string | null;
        trueFalseAnswers?: Record<string, boolean | null>;
        shortAnswerRaw?: string;
        essayText?: string;
      }
    >;
  };

  const nowIso = new Date().toISOString();
  const answers = body.answers || {};

  for (const [questionId, val] of Object.entries(answers)) {
    await db.execute({
      sql: `INSERT INTO attempt_answers
            (id, attempt_id, question_id, selected_choice, true_false_answers_json, short_answer_raw, essay_text, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(attempt_id, question_id) DO UPDATE SET
              selected_choice = excluded.selected_choice,
              true_false_answers_json = excluded.true_false_answers_json,
              short_answer_raw = excluded.short_answer_raw,
              essay_text = excluded.essay_text,
              updated_at = excluded.updated_at`,
      args: [
        crypto.randomUUID(),
        attemptId,
        questionId,
        val.selectedChoice || null,
        val.trueFalseAnswers ? JSON.stringify(val.trueFalseAnswers) : null,
        val.shortAnswerRaw ?? null,
        val.essayText ?? null,
        nowIso,
      ],
    });
  }

  await db.execute({
    sql: `UPDATE exam_attempts SET last_saved_at = ? WHERE id = ?`,
    args: [nowIso, attemptId],
  });

  return NextResponse.json({ ok: true, savedAt: nowIso });
}
