import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { bumpCatalogVersion, getDb, getSystemSettings, writeAuditLog } from '@/lib/db';
import { normalizeClassCode, type ScoringPolicy } from '@/lib/integration';

export async function GET() {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const [db, settings] = await Promise.all([getDb(), getSystemSettings()]);

  const [assignRes, examsRes] = await Promise.all([
    db.execute({
      sql: `SELECT ea.*,
                   e.exam_code, e.title AS exam_title, e.grade, e.status AS exam_status, e.duration_minutes,
                   (SELECT COUNT(DISTINCT a.student_id)
                    FROM exam_attempts a
                    WHERE a.exam_id = ea.exam_id AND a.class_name = ea.target_class AND a.status != 'in_progress') AS submitted_students,
                   (SELECT COUNT(*)
                    FROM students s
                    WHERE s.class_name = ea.target_class) AS class_students
            FROM exam_assignments ea
            JOIN exams e ON e.id = ea.exam_id
            ORDER BY ea.created_at DESC`,
      args: [],
    }),
    db.execute({
      sql: `SELECT id, exam_code, title, grade, duration_minutes, status
            FROM exams
            WHERE status = 'published'
            ORDER BY CAST(COALESCE(NULLIF(grade, ''), '99') AS INTEGER) ASC, updated_at DESC`,
      args: [],
    }),
  ]);

  return NextResponse.json({
    assignments: assignRes.rows.map((r) => ({
      id: String(r.id),
      examId: String(r.exam_id),
      examCode: String(r.exam_code),
      examTitle: String(r.exam_title),
      grade: String(r.grade || ''),
      examStatus: String(r.exam_status || ''),
      targetClass: String(r.target_class),
      dueAt: r.due_at ? String(r.due_at) : null,
      scoringPolicy: String(r.scoring_policy || 'highest') as ScoringPolicy,
      isRequired: Number(r.is_required ?? 1) === 1,
      isActive: Number(r.is_active ?? 1) === 1,
      note: r.note ? String(r.note) : '',
      submittedStudents: Number(r.submitted_students || 0),
      classStudents: Number(r.class_students || 0),
      createdAt: String(r.created_at),
    })),
    publishedExams: examsRes.rows.map((e) => ({
      id: String(e.id),
      examCode: String(e.exam_code),
      title: String(e.title),
      grade: String(e.grade || ''),
      durationMinutes: Number(e.duration_minutes || 60),
    })),
    classList: settings.classList,
  });
}

export async function POST(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const body = (await req.json()) as {
    examId?: string;
    targetClasses?: string[];
    dueAt?: string | null;
    scoringPolicy?: ScoringPolicy;
    isRequired?: boolean;
    note?: string;
  };

  const examId = String(body.examId || '').trim();
  const targetClasses = Array.from(
    new Set((body.targetClasses || []).map(normalizeClassCode).filter(Boolean))
  );
  const dueAt = body.dueAt ? new Date(String(body.dueAt)).toISOString() : null;
  const scoringPolicy: ScoringPolicy =
    body.scoringPolicy === 'latest' || body.scoringPolicy === 'first'
      ? body.scoringPolicy
      : 'highest';
  const isRequired = body.isRequired === false ? 0 : 1;
  const note = String(body.note || '').trim().slice(0, 300) || null;

  if (!examId) {
    return NextResponse.json({ error: 'Vui lòng chọn đề kiểm tra cần giao.' }, { status: 400 });
  }
  if (!targetClasses.length) {
    return NextResponse.json({ error: 'Vui lòng chọn ít nhất một lớp để giao đề.' }, { status: 400 });
  }

  const db = await getDb();
  const exRes = await db.execute({
    sql: `SELECT id, title, status FROM exams WHERE id = ? LIMIT 1`,
    args: [examId],
  });
  if (exRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy đề đã chọn.' }, { status: 404 });
  }
  const examTitle = String(exRes.rows[0].title);
  const nowIso = new Date().toISOString();

  for (const cls of targetClasses) {
    await db.execute({
      sql: `INSERT INTO exam_assignments
            (id, exam_id, target_class, due_at, scoring_policy, is_required, is_active, note, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
            ON CONFLICT(exam_id, target_class) DO UPDATE SET
              due_at = excluded.due_at,
              scoring_policy = excluded.scoring_policy,
              is_required = excluded.is_required,
              is_active = 1,
              note = excluded.note,
              updated_at = excluded.updated_at`,
      args: [
        crypto.randomUUID(),
        examId,
        cls,
        dueAt,
        scoringPolicy,
        isRequired,
        note,
        teacher.username,
        nowIso,
        nowIso,
      ],
    });
  }

  await writeAuditLog({
    action: 'assign_exam',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'exam',
    targetId: examId,
    summary: `Giao đề "${examTitle}" cho ${targetClasses.join(', ')} (cách tính điểm: ${scoringPolicy})`,
    details: { targetClasses, dueAt, scoringPolicy, isRequired },
  });

  await bumpCatalogVersion();

  return NextResponse.json({ ok: true, assignedCount: targetClasses.length });
}

export async function DELETE(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }
  const id = String(req.nextUrl.searchParams.get('id') || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'Thiếu mã giao đề cần xóa.' }, { status: 400 });
  }

  const db = await getDb();
  await db.execute({
    sql: `DELETE FROM exam_assignments WHERE id = ?`,
    args: [id],
  });

  await writeAuditLog({
    action: 'unassign_exam',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'exam_assignment',
    targetId: id,
    summary: `Gỡ phân công giao đề ${id}`,
  });

  await bumpCatalogVersion();

  return NextResponse.json({ ok: true });
}
