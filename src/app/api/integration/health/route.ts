import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json({ error: 'Khóa kết nối Integration không hợp lệ.' }, { status: 401 });
  }

  const db = await getDb();
  const [examsRes, assignRes, linkedRes, attemptsRes, pendingMandRes] = await Promise.all([
    db.execute(`SELECT COUNT(*) AS cnt FROM exams WHERE status = 'published'`),
    db.execute(`SELECT COUNT(*) AS cnt FROM exam_assignments WHERE is_active = 1`),
    db.execute(`SELECT COUNT(*) AS cnt FROM students WHERE external_student_id IS NOT NULL`),
    db.execute(`SELECT COUNT(*) AS cnt FROM exam_attempts WHERE status != 'in_progress'`),
    db.execute(`
      SELECT COUNT(DISTINCT s.id) AS cnt
      FROM students s
      JOIN exam_assignments ea ON ea.target_class = s.class_name
      JOIN exams e ON e.id = ea.exam_id
      WHERE s.external_student_id IS NOT NULL
        AND ea.is_active = 1
        AND ea.is_required = 1
        AND e.status = 'published'
        AND NOT EXISTS (
          SELECT 1 FROM exam_attempts a
          WHERE a.student_id = s.id AND a.exam_id = ea.exam_id AND a.status != 'in_progress'
        )
        AND NOT EXISTS (
          SELECT 1 FROM exam_exemptions ex
          WHERE ex.exam_id = ea.exam_id AND ex.external_student_id = s.external_student_id
        )
    `),
  ]);

  return NextResponse.json({
    ok: true,
    service: 'anphuckiemtra',
    publishedExamsCount: Number(examsRes.rows[0]?.cnt || 0),
    activeAssignmentsCount: Number(assignRes.rows[0]?.cnt || 0),
    linkedStudentsCount: Number(linkedRes.rows[0]?.cnt || 0),
    submittedAttemptsCount: Number(attemptsRes.rows[0]?.cnt || 0),
    pendingMandatoryStudentsCount: Number(pendingMandRes.rows[0]?.cnt || 0),
    timestamp: new Date().toISOString(),
  });
}
