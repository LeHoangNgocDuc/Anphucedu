import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { bumpCatalogVersion, getDb, writeAuditLog } from '@/lib/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const { attemptId } = await context.params;
  const db = await getDb();

  const attemptRes = await db.execute({
    sql: `SELECT ea.*, e.title AS exam_title, e.exam_code, e.enable_essay,
                 er.objective_score, er.essay_score, er.total_score, er.max_score, er.grading_status, er.completed_seconds
          FROM exam_attempts ea
          JOIN exams e ON e.id = ea.exam_id
          LEFT JOIN exam_results er ON er.attempt_id = ea.id
          WHERE ea.id = ? LIMIT 1`,
    args: [attemptId],
  });

  if (attemptRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy bài làm.' }, { status: 404 });
  }
  const attempt = attemptRes.rows[0];
  const versionId = String(attempt.exam_version_id);

  const [sectionsRes, questionsRes, keysRes, answersRes] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM exam_sections WHERE exam_version_id = ? ORDER BY order_index ASC`,
      args: [versionId],
    }),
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

  const keyMap = new Map<string, Record<string, unknown>>();
  for (const k of keysRes.rows) {
    keyMap.set(String(k.question_id), {
      correctChoice: k.correct_choice ? String(k.correct_choice) : null,
      trueFalseKeys: k.true_false_keys_json ? JSON.parse(String(k.true_false_keys_json)) : null,
      acceptedShortAnswers: k.accepted_short_answers_json
        ? JSON.parse(String(k.accepted_short_answers_json))
        : null,
      rubricBlocks: JSON.parse(String(k.rubric_blocks_json || '[]')),
    });
  }

  const ansMap = new Map<string, Record<string, unknown>>();
  for (const a of answersRes.rows) {
    ansMap.set(String(a.question_id), {
      selectedChoice: a.selected_choice ? String(a.selected_choice) : null,
      trueFalseAnswers: a.true_false_answers_json
        ? JSON.parse(String(a.true_false_answers_json))
        : null,
      shortAnswerRaw: a.short_answer_raw ? String(a.short_answer_raw) : '',
      shortAnswerNormalized: a.short_answer_normalized
        ? String(a.short_answer_normalized)
        : '',
      essayText: a.essay_text ? String(a.essay_text) : '',
      isCorrect: a.is_correct === null ? null : Number(a.is_correct) === 1,
      earnedPoints: Number(a.earned_points || 0),
      maxPoints: Number(a.max_points || 0),
      teacherComment: a.teacher_comment ? String(a.teacher_comment) : '',
    });
  }

  const enableEssay = Number(attempt.enable_essay) === 1;
  const filteredQuestions = questionsRes.rows.filter(
    (q) => enableEssay || String(q.question_type) !== 'essay'
  );

  return NextResponse.json({
    attempt,
    sections: sectionsRes.rows
      .filter((s) => enableEssay || String(s.scoring_rule) !== 'essay')
      .map((s) => ({
        id: String(s.id),
        partLabel: String(s.part_label),
        title: String(s.title),
      })),
    questions: filteredQuestions.map((q) => {
      const qId = String(q.id);
      return {
        id: qId,
        sectionId: String(q.section_id),
        questionLabel: String(q.question_label),
        questionType: String(q.question_type),
        points: Number(q.points),
        stemBlocks: JSON.parse(String(q.stem_blocks_json || '[]')),
        choices: JSON.parse(String(q.choices_json || '[]')),
        statements: JSON.parse(String(q.statements_json || '[]')),
        answerKey: keyMap.get(qId) || null,
        studentAnswer: ansMap.get(qId) || null,
      };
    }),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const { attemptId } = await context.params;
  const body = (await req.json()) as {
    grades: Array<{
      questionId: string;
      earnedPoints: number;
      teacherComment?: string;
    }>;
  };

  const db = await getDb();
  const now = new Date().toISOString();

  for (const g of body.grades || []) {
    const qRes = await db.execute({
      sql: `SELECT points FROM exam_questions WHERE id = ? LIMIT 1`,
      args: [g.questionId],
    });
    const maxPts = Number(qRes.rows[0]?.points || 1);
    const clamped = Math.max(0, Math.min(maxPts, Number(g.earnedPoints || 0)));

    await db.execute({
      sql: `INSERT INTO attempt_answers
            (id, attempt_id, question_id, earned_points, max_points, teacher_comment, graded_by, graded_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(attempt_id, question_id) DO UPDATE SET
              earned_points = excluded.earned_points,
              teacher_comment = excluded.teacher_comment,
              graded_by = excluded.graded_by,
              graded_at = excluded.graded_at,
              updated_at = excluded.updated_at`,
      args: [
        crypto.randomUUID(),
        attemptId,
        g.questionId,
        clamped,
        maxPts,
        g.teacherComment || null,
        teacher.username,
        now,
        now,
      ],
    });
  }

  // Recompute objective & essay totals
  const totalsRes = await db.execute({
    sql: `SELECT
            eq.question_type,
            SUM(aa.earned_points) AS sum_pts
          FROM attempt_answers aa
          JOIN exam_questions eq ON eq.id = aa.question_id
          WHERE aa.attempt_id = ?
          GROUP BY CASE WHEN eq.question_type = 'essay' THEN 'essay' ELSE 'objective' END`,
    args: [attemptId],
  });

  let objScore = 0;
  let essayScore = 0;
  for (const r of totalsRes.rows) {
    if (String(r.question_type) === 'essay') essayScore += Number(r.sum_pts || 0);
    else objScore += Number(r.sum_pts || 0);
  }
  const totalScore = Number((objScore + essayScore).toFixed(2));

  await db.execute({
    sql: `UPDATE exam_results
          SET objective_score = ?, essay_score = ?, total_score = ?, grading_status = 'fully_graded', updated_at = ?
          WHERE attempt_id = ?`,
    args: [Number(objScore.toFixed(2)), Number(essayScore.toFixed(2)), totalScore, now, attemptId],
  });
  await db.execute({
    sql: `UPDATE exam_attempts SET status = 'graded' WHERE id = ?`,
    args: [attemptId],
  });

  await writeAuditLog({
    action: 'grade_essay',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'attempt',
    targetId: attemptId,
    summary: `Giáo viên chấm điểm thủ công bài làm (Tổng điểm mới: ${totalScore})`,
  });

  await bumpCatalogVersion();
  return NextResponse.json({ ok: true, totalScore });
}
