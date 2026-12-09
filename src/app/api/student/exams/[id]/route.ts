import { NextResponse, type NextRequest } from 'next/server';
import { getStudentSession } from '@/lib/auth';
import { getDb, getSystemSettings } from '@/lib/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const [db, settings, studentSession] = await Promise.all([
    getDb(),
    getSystemSettings(),
    getStudentSession(),
  ]);

  const examRes = await db.execute({
    sql: `SELECT * FROM exams WHERE id = ? AND status = 'published' LIMIT 1`,
    args: [id],
  });

  if (examRes.rows.length === 0) {
    return NextResponse.json(
      { error: 'Đề ôn tập này chưa mở hoặc không tồn tại.' },
      { status: 404 }
    );
  }
  const exam = examRes.rows[0];
  const enableEssay = Number(exam.enable_essay) === 1;
  const versionId = String(exam.current_version_id);

  // Count breakdown of question types WITHOUT reading answer keys!
  const typeCountsRes = await db.execute({
    sql: `SELECT question_type, COUNT(*) AS cnt, SUM(points) AS sum_pts
          FROM exam_questions
          WHERE exam_version_id = ?
          GROUP BY question_type`,
    args: [versionId],
  });

  const breakdown: Array<{ questionType: string; count: number; points: number }> = [];
  let totalQuestions = 0;
  let totalPoints = 0;

  for (const r of typeCountsRes.rows) {
    const qt = String(r.question_type);
    if (!enableEssay && qt === 'essay') continue;
    const cnt = Number(r.cnt || 0);
    const pts = Number(Number(r.sum_pts || 0).toFixed(2));
    breakdown.push({ questionType: qt, count: cnt, points: pts });
    totalQuestions += cnt;
    totalPoints += pts;
  }

  let existingInProgressAttemptId: string | null = null;
  let completedAttemptCount = 0;

  if (studentSession) {
    const attRes = await db.execute({
      sql: `SELECT id, status FROM exam_attempts
            WHERE student_id = ? AND exam_id = ?
            ORDER BY started_at DESC`,
      args: [studentSession.studentId, id],
    });
    for (const a of attRes.rows) {
      if (String(a.status) === 'in_progress' && !existingInProgressAttemptId) {
        existingInProgressAttemptId = String(a.id);
      } else if (String(a.status) !== 'in_progress') {
        completedAttemptCount++;
      }
    }
  }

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
      versionNumber: Number(exam.active_version_number || 1),
      allowRetake: Number(exam.allow_retake) === 1,
      enableEssay,
      scoreReleaseMode: String(exam.score_release_mode),
      schoolHeader: exam.school_header ? String(exam.school_header) : null,
      totalQuestions,
      totalPoints: Number(totalPoints.toFixed(2)),
      breakdown,
    },
    classList: settings.classList,
    studentSession: studentSession
      ? {
          studentCode: studentSession.studentCode,
          fullName: studentSession.fullName,
          className: studentSession.className,
        }
      : null,
    existingInProgressAttemptId,
    completedAttemptCount,
  });
}
