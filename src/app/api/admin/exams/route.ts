import type { InValue } from '@libsql/client';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import type { ExamSummary, ParseWarning } from '@/lib/types';

export async function GET(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const db = await getDb();
  const sp = req.nextUrl.searchParams;
  const q = (sp.get('q') || '').trim();
  const grade = (sp.get('grade') || '').trim();
  const semester = (sp.get('semester') || '').trim();
  const topic = (sp.get('topic') || '').trim();
  const status = (sp.get('status') || '').trim();
  const page = Math.max(1, Number(sp.get('page') || '1'));
  const pageSize = Math.min(50, Math.max(5, Number(sp.get('pageSize') || '15')));

  const conditions: string[] = [];
  const args: InValue[] = [];

  if (q) {
    conditions.push(`(e.title LIKE ? OR e.exam_code LIKE ? OR e.topic LIKE ?)`);
    const like = `%${q}%`;
    args.push(like, like, like);
  }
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
  if (status) {
    conditions.push(`e.status = ?`);
    args.push(status);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRes, rowsRes, statusCountsRes] = await Promise.all([
    db.execute({
      sql: `SELECT COUNT(*) AS total FROM exams e ${whereSql}`,
      args,
    }),
    db.execute({
      sql: `SELECT
              e.*,
              ev.total_questions,
              ev.total_points,
              ev.has_essay,
              ev.parse_warnings_json,
              (SELECT COUNT(*) FROM exam_attempts ea WHERE ea.exam_id = e.id AND ea.status != 'in_progress') AS attempt_count
            FROM exams e
            LEFT JOIN exam_versions ev ON ev.id = e.current_version_id
            ${whereSql}
            ORDER BY e.updated_at DESC
            LIMIT ? OFFSET ?`,
      args: [...args, pageSize, (page - 1) * pageSize],
    }),
    db.execute({
      sql: `SELECT status, COUNT(*) AS cnt FROM exams GROUP BY status`,
      args: [],
    }),
  ]);

  const total = Number(countRes.rows[0]?.total || 0);
  const items: ExamSummary[] = rowsRes.rows.map((r) => {
    let warnings: ParseWarning[] = [];
    try {
      warnings = JSON.parse(String(r.parse_warnings_json || '[]'));
    } catch {
      warnings = [];
    }
    return {
      id: String(r.id),
      examCode: String(r.exam_code),
      title: String(r.title),
      subject: String(r.subject),
      grade: String(r.grade),
      semester: String(r.semester),
      topic: String(r.topic),
      durationMinutes: Number(r.duration_minutes || 60),
      status: String(r.status) as ExamSummary['status'],
      currentVersionId: r.current_version_id ? String(r.current_version_id) : null,
      activeVersionNumber: Number(r.active_version_number || 1),
      allowRetake: Number(r.allow_retake) === 1,
      enableEssay: Number(r.enable_essay) === 1,
      scoreReleaseMode: String(r.score_release_mode || 'immediate') as ExamSummary['scoreReleaseMode'],
      scoresReleased: Number(r.scores_released) === 1,
      openAt: r.open_at ? String(r.open_at) : null,
      closeAt: r.close_at ? String(r.close_at) : null,
      attemptCount: Number(r.attempt_count || 0),
      totalQuestions: Number(r.total_questions || 0),
      totalPoints: Number(r.total_points || 10),
      hasEssay: Number(r.has_essay) === 1,
      warningCount: warnings.length,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  });

  const stats: Record<string, number> = {
    all: 0,
    draft: 0,
    needs_review: 0,
    published: 0,
    archived: 0,
  };
  for (const row of statusCountsRes.rows) {
    const st = String(row.status);
    const cnt = Number(row.cnt || 0);
    stats[st] = cnt;
    stats.all += cnt;
  }

  return NextResponse.json({
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    stats,
  });
}
