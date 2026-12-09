import type { InValue } from '@libsql/client';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { getDb } from '@/lib/db';

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const db = await getDb();
  const sp = req.nextUrl.searchParams;
  const examId = (sp.get('examId') || '').trim();
  const className = (sp.get('className') || '').trim();
  const studentQuery = (sp.get('studentQuery') || '').trim();
  const gradingStatus = (sp.get('gradingStatus') || '').trim();
  const format = (sp.get('format') || '').trim();
  const page = Math.max(1, Number(sp.get('page') || '1'));
  const pageSize = Math.min(100, Math.max(10, Number(sp.get('pageSize') || '20')));

  const conditions: string[] = [`ea.status != 'in_progress'`];
  const args: InValue[] = [];

  if (examId) {
    conditions.push(`ea.exam_id = ?`);
    args.push(examId);
  }
  if (className) {
    conditions.push(`ea.class_name = ?`);
    args.push(className);
  }
  if (studentQuery) {
    conditions.push(`(ea.student_name LIKE ? OR ea.student_code LIKE ?)`);
    args.push(`%${studentQuery}%`, `%${studentQuery}%`);
  }
  if (gradingStatus) {
    conditions.push(`er.grading_status = ?`);
    args.push(gradingStatus);
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;

  // CSV / Excel Export (UTF-8 BOM for Microsoft Excel Vietnamese characters, always includes Exam & Version!)
  if (format === 'csv') {
    const exportRes = await db.execute({
      sql: `SELECT
              e.exam_code,
              e.title AS exam_title,
              ea.version_number,
              ea.attempt_number,
              ea.student_code,
              ea.student_name,
              ea.class_name,
              er.objective_score,
              er.essay_score,
              er.total_score,
              er.max_score,
              er.grading_status,
              er.completed_seconds,
              ea.started_at,
              ea.submitted_at
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
            LEFT JOIN exam_results er ON er.attempt_id = ea.id
            ${whereSql}
            ORDER BY ea.class_name ASC, er.total_score DESC, ea.submitted_at ASC`,
      args,
    });

    const header = [
      'Mã đề',
      'Tên đề',
      'Phiên bản đề',
      'Lần làm',
      'Mã học sinh',
      'Họ và tên',
      'Lớp',
      'Điểm Trắc nghiệm',
      'Điểm Tự luận',
      'Tổng điểm',
      'Thang điểm đề',
      'Điểm quy đổi thang 10',
      'Thời gian làm (giây)',
      'Trạng thái chấm',
      'Thời điểm bắt đầu',
      'Thời điểm nộp bài',
    ];

    const lines = [header.map(escapeCsvCell).join(',')];
    for (const r of exportRes.rows) {
      const total = Number(r.total_score || 0);
      const max = Number(r.max_score || 10) || 10;
      const scaled10 = Number(((total / max) * 10).toFixed(2));
      const statusLabel =
        String(r.grading_status) === 'pending_essay'
          ? 'Chờ chấm Tự luận'
          : 'Đã chấm xong';
      lines.push(
        [
          r.exam_code,
          r.exam_title,
          `v${r.version_number}`,
          r.attempt_number,
          r.student_code,
          r.student_name,
          r.class_name,
          r.objective_score,
          r.essay_score,
          total,
          max,
          scaled10,
          r.completed_seconds,
          statusLabel,
          r.started_at,
          r.submitted_at,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ket-qua-ngan-hang-de-${stamp}.csv"`,
      },
    });
  }

  const [countRes, rowsRes, summaryRes, classStatsRes, examsFilterRes] =
    await Promise.all([
      db.execute({
        sql: `SELECT COUNT(*) AS total
              FROM exam_attempts ea
              LEFT JOIN exam_results er ON er.attempt_id = ea.id
              ${whereSql}`,
        args,
      }),
      db.execute({
        sql: `SELECT
                ea.id AS attempt_id,
                ea.student_id,
                ea.student_code,
                ea.student_name,
                ea.class_name,
                ea.exam_id,
                ea.exam_version_id,
                ea.version_number,
                ea.attempt_number,
                ea.started_at,
                ea.submitted_at,
                e.exam_code,
                e.title AS exam_title,
                er.objective_score,
                er.essay_score,
                er.total_score,
                er.max_score,
                er.grading_status,
                er.completed_seconds
              FROM exam_attempts ea
              JOIN exams e ON e.id = ea.exam_id
              LEFT JOIN exam_results er ON er.attempt_id = ea.id
              ${whereSql}
              ORDER BY ea.submitted_at DESC
              LIMIT ? OFFSET ?`,
        args: [...args, pageSize, (page - 1) * pageSize],
      }),
      db.execute({
        sql: `SELECT
                COUNT(*) AS total_attempts,
                AVG(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS avg_scaled10,
                MAX(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS max_scaled10,
                SUM(CASE WHEN er.grading_status = 'pending_essay' THEN 1 ELSE 0 END) AS pending_essay_count
              FROM exam_attempts ea
              LEFT JOIN exam_results er ON er.attempt_id = ea.id
              ${whereSql}`,
        args,
      }),
      db.execute({
        sql: `SELECT
                ea.class_name,
                COUNT(*) AS attempt_count,
                COUNT(DISTINCT ea.student_id) AS student_count,
                AVG(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS avg_scaled10
              FROM exam_attempts ea
              LEFT JOIN exam_results er ON er.attempt_id = ea.id
              ${whereSql}
              GROUP BY ea.class_name
              ORDER BY ea.class_name ASC`,
        args,
      }),
      db.execute({
        sql: `SELECT id, exam_code, title, grade FROM exams ORDER BY updated_at DESC`,
        args: [],
      }),
    ]);

  // Most-missed questions analytics ("Các câu nhiều học sinh làm sai" — Section 9)
  const missedArgs: InValue[] = [];
  const missedConds: string[] = [
    `ea.status != 'in_progress'`,
    `eq.question_type != 'essay'`,
  ];
  if (examId) {
    missedConds.push(`ea.exam_id = ?`);
    missedArgs.push(examId);
  }
  if (className) {
    missedConds.push(`ea.class_name = ?`);
    missedArgs.push(className);
  }

  const mostMissedRes = await db.execute({
    sql: `SELECT
            eq.id AS question_id,
            eq.question_label,
            eq.question_type,
            eq.points AS max_points,
            es.part_label,
            e.title AS exam_title,
            ev.version_number,
            COUNT(aa.id) AS total_answered,
            SUM(CASE WHEN aa.earned_points < eq.points THEN 1 ELSE 0 END) AS wrong_or_partial_count,
            AVG(aa.earned_points) AS avg_earned_points
          FROM attempt_answers aa
          JOIN exam_attempts ea ON ea.id = aa.attempt_id
          JOIN exam_questions eq ON eq.id = aa.question_id
          JOIN exam_sections es ON es.id = eq.section_id
          JOIN exam_versions ev ON ev.id = eq.exam_version_id
          JOIN exams e ON e.id = ea.exam_id
          WHERE ${missedConds.join(' AND ')}
          GROUP BY eq.id
          HAVING wrong_or_partial_count > 0
          ORDER BY (CAST(wrong_or_partial_count AS REAL) / COUNT(aa.id)) DESC, wrong_or_partial_count DESC
          LIMIT 12`,
    args: missedArgs,
  });

  const total = Number(countRes.rows[0]?.total || 0);
  const sumRow = summaryRes.rows[0] || {};

  return NextResponse.json({
    items: rowsRes.rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    summary: {
      totalAttempts: Number(sumRow.total_attempts || 0),
      avgScaled10: Number(Number(sumRow.avg_scaled10 || 0).toFixed(2)),
      maxScaled10: Number(Number(sumRow.max_scaled10 || 0).toFixed(2)),
      pendingEssayCount: Number(sumRow.pending_essay_count || 0),
    },
    classBreakdown: classStatsRes.rows.map((c) => ({
      className: String(c.class_name),
      attemptCount: Number(c.attempt_count || 0),
      studentCount: Number(c.student_count || 0),
      avgScaled10: Number(Number(c.avg_scaled10 || 0).toFixed(2)),
    })),
    mostMissedQuestions: mostMissedRes.rows.map((m) => {
      const answered = Number(m.total_answered || 1);
      const wrong = Number(m.wrong_or_partial_count || 0);
      return {
        questionId: String(m.question_id),
        partLabel: String(m.part_label),
        questionLabel: String(m.question_label),
        questionType: String(m.question_type),
        examTitle: String(m.exam_title),
        versionNumber: Number(m.version_number),
        totalAnswered: answered,
        wrongCount: wrong,
        wrongRatePercent: Math.round((wrong / answered) * 100),
        avgEarnedPoints: Number(Number(m.avg_earned_points || 0).toFixed(2)),
        maxPoints: Number(m.max_points || 0),
      };
    }),
    availableExams: examsFilterRes.rows,
  });
}
