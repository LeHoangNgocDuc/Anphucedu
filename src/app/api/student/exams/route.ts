import type { InValue } from '@libsql/client';
import { NextResponse, type NextRequest } from 'next/server';
import { getStudentSession } from '@/lib/auth';
import { getDb, getSystemSettings } from '@/lib/db';

export async function GET(req: NextRequest) {
  const [db, settings, studentSession] = await Promise.all([
    getDb(),
    getSystemSettings(),
    getStudentSession(),
  ]);

  const sp = req.nextUrl.searchParams;
  const grade = (sp.get('grade') || '').trim();
  const semester = (sp.get('semester') || '').trim();
  const topic = (sp.get('topic') || '').trim();
  const q = (sp.get('q') || '').trim();

  const conditions: string[] = [`e.status = 'published'`];
  const args: InValue[] = [];

  if (grade) {
    conditions.push(`e.grade = ?`);
    args.push(grade);
  }
  if (semester) {
    conditions.push(`e.semester = ?`);
    args.push(semester);
  }
  if (topic) {
    conditions.push(`e.topic LIKE ?`);
    args.push(`%${topic}%`);
  }
  if (q) {
    conditions.push(`(e.title LIKE ? OR e.exam_code LIKE ? OR e.topic LIKE ?)`);
    const like = `%${q}%`;
    args.push(like, like, like);
  }

  const nowIso = new Date().toISOString();
  const rowsRes = await db.execute({
    sql: `SELECT
            e.id,
            e.exam_code,
            e.title,
            e.subject,
            e.grade,
            e.semester,
            e.topic,
            e.duration_minutes,
            e.active_version_number,
            e.allow_retake,
            e.enable_essay,
            e.open_at,
            e.close_at,
            e.school_header,
            (SELECT COUNT(*) FROM exam_questions eq
             WHERE eq.exam_version_id = e.current_version_id
               AND (e.enable_essay = 1 OR eq.question_type != 'essay')) AS active_question_count,
            (SELECT SUM(eq.points) FROM exam_questions eq
             WHERE eq.exam_version_id = e.current_version_id
               AND (e.enable_essay = 1 OR eq.question_type != 'essay')) AS active_total_points
          FROM exams e
          WHERE ${conditions.join(' AND ')}
          ORDER BY CAST(e.grade AS INTEGER) ASC, e.updated_at DESC`,
    args,
  });

  const exams = rowsRes.rows
    .filter((r) => {
      if (r.open_at && String(r.open_at) > nowIso) return false;
      if (r.close_at && String(r.close_at) < nowIso) return false;
      return true;
    })
    .map((r) => ({
      id: String(r.id),
      examCode: String(r.exam_code),
      title: String(r.title),
      subject: String(r.subject),
      grade: String(r.grade),
      semester: String(r.semester),
      topic: String(r.topic),
      durationMinutes: Number(r.duration_minutes),
      versionNumber: Number(r.active_version_number || 1),
      allowRetake: Number(r.allow_retake) === 1,
      enableEssay: Number(r.enable_essay) === 1,
      questionCount: Number(r.active_question_count || 0),
      totalPoints: Number(Number(r.active_total_points || 10).toFixed(2)),
      schoolHeader: r.school_header ? String(r.school_header) : null,
      closeAt: r.close_at ? String(r.close_at) : null,
    }));

  // Also fetch student's own recent attempts if signed in
  let myAttempts: unknown[] = [];
  if (studentSession) {
    const attRes = await db.execute({
      sql: `SELECT
              ea.id,
              ea.exam_id,
              ea.version_number,
              ea.attempt_number,
              ea.status,
              ea.started_at,
              ea.submitted_at,
              e.title AS exam_title,
              e.score_release_mode,
              e.scores_released,
              er.total_score,
              er.max_score,
              er.grading_status
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
            LEFT JOIN exam_results er ON er.attempt_id = ea.id
            WHERE ea.student_id = ?
            ORDER BY ea.started_at DESC
            LIMIT 10`,
      args: [studentSession.studentId],
    });
    myAttempts = attRes.rows.map((a) => {
      const canSeeScore =
        String(a.status) !== 'in_progress' &&
        (String(a.score_release_mode) === 'immediate' || Number(a.scores_released) === 1);
      return {
        id: String(a.id),
        examId: String(a.exam_id),
        examTitle: String(a.exam_title),
        versionNumber: Number(a.version_number),
        attemptNumber: Number(a.attempt_number),
        status: String(a.status),
        startedAt: String(a.started_at),
        submittedAt: a.submitted_at ? String(a.submitted_at) : null,
        canSeeScore,
        totalScore: canSeeScore ? Number(a.total_score || 0) : null,
        maxScore: canSeeScore ? Number(a.max_score || 10) : null,
        gradingStatus: String(a.grading_status || 'auto_graded'),
      };
    });
  }

  return NextResponse.json({
    exams,
    classList: settings.classList,
    studentSession: studentSession
      ? {
          studentCode: studentSession.studentCode,
          fullName: studentSession.fullName,
          className: studentSession.className,
        }
      : null,
    myAttempts,
  });
}
