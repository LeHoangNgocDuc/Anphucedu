import { metric } from '@vercel/functions';
import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getStudentSession } from '@/lib/auth';
import { bumpCatalogVersion, getDb } from '@/lib/db';
import { gradeObjectiveQuestion } from '@/lib/grading';
import {
  DEFAULT_SHORT_ANSWER_CONFIG,
  type GradingStatus,
  type QuestionType,
  type ShortAnswerConfig,
} from '@/lib/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const startedPerf = performance.now();
  const { attemptId } = await context.params;
  const studentSession = await getStudentSession();
  if (!studentSession) {
    return NextResponse.json(
      { error: 'Phiên làm bài không hợp lệ. Vui lòng đăng nhập lại mã học sinh.' },
      { status: 401 }
    );
  }

  const db = await getDb();
  const attRes = await db.execute({
    sql: `SELECT ea.*, e.enable_essay, e.short_answer_config_json, e.score_release_mode, e.scores_released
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

  if (String(attempt.student_id) !== studentSession.studentId) {
    return NextResponse.json(
      { error: 'Em không có quyền nộp bài của học sinh khác.' },
      { status: 403 }
    );
  }

  if (String(attempt.status) !== 'in_progress') {
    return NextResponse.json({
      ok: true,
      alreadySubmitted: true,
    });
  }

  let bodyAnswers: Record<
    string,
    {
      selectedChoice?: string | null;
      trueFalseAnswers?: Record<string, boolean | null>;
      shortAnswerRaw?: string;
      essayText?: string;
    }
  > = {};
  try {
    const body = (await req.json()) as { answers?: typeof bodyAnswers };
    bodyAnswers = body.answers || {};
  } catch {
    bodyAnswers = {};
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const versionId = String(attempt.exam_version_id);
  const enableEssay = Number(attempt.enable_essay) === 1;

  let shortAnswerConfig: ShortAnswerConfig = DEFAULT_SHORT_ANSWER_CONFIG;
  try {
    shortAnswerConfig = {
      ...DEFAULT_SHORT_ANSWER_CONFIG,
      ...JSON.parse(String(attempt.short_answer_config_json || '{}')),
    };
  } catch {
    shortAnswerConfig = DEFAULT_SHORT_ANSWER_CONFIG;
  }

  // Upsert latest submitted answers first
  for (const [questionId, val] of Object.entries(bodyAnswers)) {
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

  // Load questions, answer keys, and saved answers for server-side grading
  const [questionsRes, keysRes, savedAnswersRes] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM exam_questions WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [versionId],
    }),
    db.execute({
      sql: `SELECT * FROM question_answer_keys WHERE exam_version_id = ?`,
      args: [versionId],
    }),
    db.execute({
      sql: `SELECT * FROM attempt_answers WHERE attempt_id = ?`,
      args: [attemptId],
    }),
  ]);

  const keyByQ = new Map<string, Record<string, unknown>>();
  for (const k of keysRes.rows) {
    keyByQ.set(String(k.question_id), k as Record<string, unknown>);
  }

  const savedByQ = new Map<string, Record<string, unknown>>();
  for (const s of savedAnswersRes.rows) {
    savedByQ.set(String(s.question_id), s as Record<string, unknown>);
  }

  let objectiveScore = 0;
  let maxScore = 0;
  let hasActiveEssay = false;

  for (const q of questionsRes.rows) {
    const qType = String(q.question_type) as QuestionType;
    if (!enableEssay && qType === 'essay') continue;

    const qId = String(q.id);
    const qPoints = Number(q.points || 0);
    maxScore += qPoints;

    if (qType === 'essay') {
      hasActiveEssay = true;
    }

    const keyRow = keyByQ.get(qId);
    const savedRow = savedByQ.get(qId);

    const selectedChoice = savedRow?.selected_choice
      ? String(savedRow.selected_choice)
      : null;
    const trueFalseAnswers = savedRow?.true_false_answers_json
      ? JSON.parse(String(savedRow.true_false_answers_json))
      : null;
    const shortAnswerRaw = savedRow?.short_answer_raw
      ? String(savedRow.short_answer_raw)
      : null;

    const correctChoice = keyRow?.correct_choice ? String(keyRow.correct_choice) : null;
    const trueFalseKeys = keyRow?.true_false_keys_json
      ? JSON.parse(String(keyRow.true_false_keys_json))
      : null;
    const acceptedShortAnswers = keyRow?.accepted_short_answers_json
      ? JSON.parse(String(keyRow.accepted_short_answers_json))
      : null;

    const graded = gradeObjectiveQuestion({
      questionType: qType,
      maxPoints: qPoints,
      selectedChoice,
      trueFalseAnswers,
      shortAnswerRaw,
      correctChoice,
      trueFalseKeys,
      acceptedShortAnswers,
      shortAnswerConfig,
    });

    if (qType !== 'essay') {
      objectiveScore += graded.earnedPoints;
    }

    await db.execute({
      sql: `INSERT INTO attempt_answers
            (id, attempt_id, question_id, selected_choice, true_false_answers_json, short_answer_raw, short_answer_normalized, is_correct, earned_points, max_points, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(attempt_id, question_id) DO UPDATE SET
              short_answer_normalized = excluded.short_answer_normalized,
              is_correct = excluded.is_correct,
              earned_points = excluded.earned_points,
              max_points = excluded.max_points,
              updated_at = excluded.updated_at`,
      args: [
        crypto.randomUUID(),
        attemptId,
        qId,
        selectedChoice,
        trueFalseAnswers ? JSON.stringify(trueFalseAnswers) : null,
        shortAnswerRaw,
        graded.normalizedShortAnswer || null,
        graded.isCorrect === null ? null : graded.isCorrect ? 1 : 0,
        graded.earnedPoints,
        qPoints,
        nowIso,
      ],
    });
  }

  const startedMs = new Date(String(attempt.started_at)).getTime();
  const completedSeconds = Math.max(1, Math.round((now.getTime() - startedMs) / 1000));
  const cleanObjective = Number(objectiveScore.toFixed(2));
  const cleanMax = Number((maxScore || 10).toFixed(2));
  const gradingStatus: GradingStatus = hasActiveEssay ? 'pending_essay' : 'auto_graded';

  await db.execute({
    sql: `UPDATE exam_attempts
          SET status = 'submitted', submitted_at = ?, duration_seconds = ?, last_saved_at = ?
          WHERE id = ?`,
    args: [nowIso, completedSeconds, nowIso, attemptId],
  });

  await db.execute({
    sql: `INSERT INTO exam_results
          (id, attempt_id, exam_id, exam_version_id, student_id, objective_score, essay_score, total_score, max_score, grading_status, completed_seconds, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(attempt_id) DO UPDATE SET
            objective_score = excluded.objective_score,
            total_score = excluded.total_score,
            max_score = excluded.max_score,
            grading_status = excluded.grading_status,
            completed_seconds = excluded.completed_seconds,
            updated_at = excluded.updated_at`,
    args: [
      crypto.randomUUID(),
      attemptId,
      String(attempt.exam_id),
      versionId,
      String(attempt.student_id),
      cleanObjective,
      cleanObjective,
      cleanMax,
      gradingStatus,
      completedSeconds,
      nowIso,
      nowIso,
    ],
  });

  metric('attempts.submitted', 1, { outcome: 'success' });
  metric('attempts.submit_duration_ms', performance.now() - startedPerf);
  await bumpCatalogVersion();

  const canViewScore =
    String(attempt.score_release_mode) === 'immediate' ||
    Number(attempt.scores_released) === 1;

  return NextResponse.json({
    ok: true,
    submittedAt: nowIso,
    canViewScore,
    resultSummary: canViewScore
      ? {
          objectiveScore: cleanObjective,
          essayScore: 0,
          totalScore: cleanObjective,
          maxScore: cleanMax,
          gradingStatus,
          completedSeconds,
        }
      : null,
  });
}
