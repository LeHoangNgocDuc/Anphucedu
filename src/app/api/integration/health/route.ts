import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json({ error: 'Khóa kết nối Integration không hợp lệ.' }, { status: 401 });
  }

  const db = await getDb();
  const [examsRes, assignRes, linkedRes, attemptsRes] = await Promise.all([
    db.execute(`SELECT COUNT(*) AS cnt FROM exams WHERE status = 'published'`),
    db.execute(`SELECT COUNT(*) AS cnt FROM exam_assignments WHERE is_active = 1`),
    db.execute(`SELECT COUNT(*) AS cnt FROM students WHERE external_student_id IS NOT NULL`),
    db.execute(`SELECT COUNT(*) AS cnt FROM exam_attempts WHERE status != 'in_progress'`),
  ]);

  return NextResponse.json({
    ok: true,
    service: 'anphuckiemtra',
    publishedExamsCount: Number(examsRes.rows[0]?.cnt || 0),
    activeAssignmentsCount: Number(assignRes.rows[0]?.cnt || 0),
    linkedStudentsCount: Number(linkedRes.rows[0]?.cnt || 0),
    submittedAttemptsCount: Number(attemptsRes.rows[0]?.cnt || 0),
    timestamp: new Date().toISOString(),
  });
}
