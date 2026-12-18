import type { InValue } from '@libsql/client';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { normalizeClassCode } from '@/lib/integration';

export async function GET(req: NextRequest) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json({ error: 'Khóa kết nối Integration không hợp lệ.' }, { status: 401 });
  }

  const db = await getDb();
  const limit = Math.min(50, Math.max(5, Number(req.nextUrl.searchParams.get('limit') || '25')));
  const classRaw = (req.nextUrl.searchParams.get('className') || '').trim();
  const classFilter = classRaw ? normalizeClassCode(classRaw) : '';

  const conds: string[] = [
    `ea.status != 'in_progress'`,
    `(e.score_release_mode = 'immediate' OR e.scores_released = 1)`,
  ];
  const args: InValue[] = [];
  if (classFilter) {
    conds.push(`COALESCE(s.class_name, ea.class_name) = ?`);
    args.push(classFilter);
  }

  const [rowsRes, countsRes] = await Promise.all([
    db.execute({
      sql: `SELECT ea.id AS attempt_id, ea.student_id, ea.student_code, ea.student_name,
                   COALESCE(s.class_name, ea.class_name) AS class_name,
                   s.external_student_id,
                   ea.exam_id, ea.attempt_number, ea.submitted_at,
                   e.exam_code, e.title AS exam_title,
                   er.total_score, er.max_score, er.grading_status, er.completed_seconds
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
            LEFT JOIN students s ON s.id = ea.student_id
            LEFT JOIN exam_results er ON er.attempt_id = ea.id
            WHERE ${conds.join(' AND ')}
            ORDER BY COALESCE(ea.submitted_at, ea.started_at) DESC
            LIMIT ?`,
      args: [...args, limit],
    }),
    db.execute({
      sql: `SELECT
              (SELECT COUNT(*) FROM exams WHERE status = 'published') AS published_exams,
              (SELECT COUNT(*) FROM exam_assignments WHERE is_active = 1) AS active_assignments,
              (SELECT COUNT(*) FROM students WHERE external_student_id IS NOT NULL) AS linked_students,
              (SELECT COUNT(*) FROM exam_attempts WHERE status != 'in_progress') AS submitted_attempts`,
      args: [],
    }),
  ]);

  const metrics = countsRes.rows[0] || {};
  return NextResponse.json({
    ok: true,
    summary: {
      publishedExams: Number(metrics.published_exams || 0),
      activeAssignments: Number(metrics.active_assignments || 0),
      linkedStudents: Number(metrics.linked_students || 0),
      submittedAttempts: Number(metrics.submitted_attempts || 0),
    },
    items: rowsRes.rows.map((r) => {
      const total = Number(r.total_score || 0);
      const max = Number(r.max_score || 10) || 10;
      return {
        attemptId: String(r.attempt_id),
        externalStudentId: r.external_student_id ? String(r.external_student_id) : null,
        studentCode: String(r.student_code || ''),
        studentName: String(r.student_name || ''),
        className: String(r.class_name || ''),
        examId: String(r.exam_id),
        examCode: String(r.exam_code || ''),
        examTitle: String(r.exam_title || ''),
        attemptNumber: Number(r.attempt_number || 1),
        totalScore: Number(total.toFixed(2)),
        maxScore: Number(max.toFixed(2)),
        scaled10: Number(((total / max) * 10).toFixed(2)),
        gradingStatus: String(r.grading_status || 'auto_graded'),
        submittedAt: String(r.submitted_at || ''),
      };
    }),
  });
}
