import type { InValue } from '@libsql/client';
import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { getDb, writeAuditLog } from '@/lib/db';
import type {
  ContentCategory,
  ExamSummary,
  ParseWarning,
  PeriodicTerm,
} from '@/lib/types';

export async function GET(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const db = await getDb();
  const sp = req.nextUrl.searchParams;
  const q = (sp.get('q') || '').trim();
  const grade = (sp.get('grade') || '').trim();
  const contentCategory = (sp.get('contentCategory') || '').trim();
  const semester = (sp.get('semester') || '').trim();
  const topic = (sp.get('topic') || '').trim();
  const status = (sp.get('status') || '').trim();
  const page = Math.max(1, Number(sp.get('page') || '1'));
  const pageSize = Math.min(50, Math.max(5, Number(sp.get('pageSize') || '15')));

  const conditions: string[] = [];
  const args: InValue[] = [];

  if (q) {
    conditions.push(
      `(e.title LIKE ? OR e.exam_code LIKE ? OR e.topic LIKE ? OR e.chapter_name LIKE ? OR e.lesson_name LIKE ?)`
    );
    const like = `%${q}%`;
    args.push(like, like, like, like, like);
  }
  if (grade) {
    conditions.push(`e.grade = ?`);
    args.push(grade);
  }
  if (contentCategory) {
    conditions.push(`e.content_category = ?`);
    args.push(contentCategory);
  }
  if (semester) {
    conditions.push(`e.semester = ?`);
    args.push(semester);
  }
  if (topic) {
    conditions.push(`(e.topic LIKE ? OR e.chapter_name LIKE ? OR e.lesson_name LIKE ?)`);
    args.push(`%${topic}%`, `%${topic}%`, `%${topic}%`);
  }
  if (status) {
    conditions.push(`e.status = ?`);
    args.push(status);
  } else {
    // Default "Tất cả đề" hides trashed exams unless teacher filters Trash tab explicitly
    conditions.push(`e.status != 'trashed'`);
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
              (SELECT COUNT(*) FROM exam_attempts ea WHERE ea.exam_id = e.id) AS attempt_count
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
      grade: String(r.grade || ''),
      contentCategory: String(r.content_category || 'unclassified') as ContentCategory,
      periodicTerm: r.periodic_term ? (String(r.periodic_term) as PeriodicTerm) : null,
      chapterName: r.chapter_name ? String(r.chapter_name) : null,
      lessonName: r.lesson_name ? String(r.lesson_name) : null,
      examInstructions: r.exam_instructions ? String(r.exam_instructions) : null,
      semester: String(r.semester),
      topic: String(r.topic),
      durationMinutes: Number(r.duration_minutes || 60),
      status: String(r.status) as ExamSummary['status'],
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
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
    trashed: 0,
    failed: 0,
  };
  for (const row of statusCountsRes.rows) {
    const st = String(row.status);
    const cnt = Number(row.cnt || 0);
    stats[st] = cnt;
    if (st !== 'trashed') {
      stats.all += cnt;
    }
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

/**
 * Xử lý xóa đề (chuyển vào Thùng rác bảo toàn kết quả cũ), khôi phục đề (đơn lẻ & hàng loạt)
 * và xóa vĩnh viễn có xác nhận riêng.
 */
export async function POST(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const body = (await req.json()) as {
    action: 'trash' | 'restore' | 'permanent_delete';
    examIds?: string[];
    confirmedPermanent?: boolean;
  };

  const examIds = Array.isArray(body.examIds)
    ? Array.from(new Set(body.examIds.map((x) => String(x).trim()).filter(Boolean)))
    : [];

  if (examIds.length === 0) {
    return NextResponse.json(
      { error: 'Vui lòng chọn ít nhất một đề để thực hiện.' },
      { status: 400 }
    );
  }

  const db = await getDb();
  const nowIso = new Date().toISOString();
  const placeholders = examIds.map(() => '?').join(',');

  const targetRes = await db.execute({
    sql: `SELECT e.id, e.title, e.exam_code, e.status, e.previous_status,
                 (SELECT COUNT(*) FROM exam_attempts ea WHERE ea.exam_id = e.id) AS attempt_count
          FROM exams e
          WHERE e.id IN (${placeholders})`,
    args: examIds,
  });

  if (targetRes.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy đề được chọn.' }, { status: 404 });
  }

  if (body.action === 'trash') {
    for (const row of targetRes.rows) {
      const curStatus = String(row.status);
      if (curStatus === 'trashed') continue;
      await db.execute({
        sql: `UPDATE exams
              SET previous_status = ?, status = 'trashed', deleted_at = ?, updated_at = ?
              WHERE id = ?`,
        args: [curStatus, nowIso, nowIso, String(row.id)],
      });
    }

    const titles = targetRes.rows.map((r) => String(r.title)).join('; ');
    await writeAuditLog({
      action: 'trash_exams',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: examIds[0],
      summary: `Chuyển ${targetRes.rows.length} đề vào Thùng rác: ${titles}`,
      details: { examIds },
    });

    metric('exams.lifecycle', targetRes.rows.length, { action: 'trash' });
    return NextResponse.json({
      ok: true,
      affectedCount: targetRes.rows.length,
      message: `Đã chuyển ${targetRes.rows.length} đề vào Thùng rác. Đề đã ẩn khỏi học sinh và toàn bộ bài làm/điểm số cũ được giữ nguyên.`,
    });
  }

  if (body.action === 'restore') {
    for (const row of targetRes.rows) {
      const prev = row.previous_status ? String(row.previous_status) : 'draft';
      const safeRestoreStatus =
        prev === 'published' || prev === 'needs_review' || prev === 'draft' || prev === 'archived'
          ? prev
          : 'draft';
      await db.execute({
        sql: `UPDATE exams
              SET status = ?, deleted_at = NULL, updated_at = ?
              WHERE id = ?`,
        args: [safeRestoreStatus, nowIso, String(row.id)],
      });
    }

    const titles = targetRes.rows.map((r) => String(r.title)).join('; ');
    await writeAuditLog({
      action: 'restore_exams',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: examIds[0],
      summary: `Khôi phục ${targetRes.rows.length} đề từ Thùng rác: ${titles}`,
      details: { examIds },
    });

    metric('exams.lifecycle', targetRes.rows.length, { action: 'restore' });
    return NextResponse.json({
      ok: true,
      affectedCount: targetRes.rows.length,
      message: `Đã khôi phục ${targetRes.rows.length} đề thành công.`,
    });
  }

  if (body.action === 'permanent_delete') {
    if (!body.confirmedPermanent) {
      return NextResponse.json(
        { error: 'Cần xác nhận bước cảnh báo xóa vĩnh viễn trước khi thực hiện.' },
        { status: 400 }
      );
    }

    const skippedWithAttempts: string[] = [];
    let permanentlyDeletedCount = 0;

    for (const row of targetRes.rows) {
      const exId = String(row.id);
      const exTitle = String(row.title);
      const attCnt = Number(row.attempt_count || 0);

      // Section 4 strict rule: NEVER delete exams that have historical student attempts/results!
      if (attCnt > 0) {
        skippedWithAttempts.push(`${exTitle} (${attCnt} lượt làm bài)`);
        // Keep safely in trashed/archived so student results remain intact
        await db.execute({
          sql: `UPDATE exams SET status = 'trashed', deleted_at = COALESCE(deleted_at, ?), updated_at = ? WHERE id = ?`,
          args: [nowIso, nowIso, exId],
        });
        continue;
      }

      // Exam has 0 attempts: safe to remove version tree & assets referencing ONLY this exam's versions
      const verRes = await db.execute({
        sql: `SELECT id FROM exam_versions WHERE exam_id = ?`,
        args: [exId],
      });
      const verIds = verRes.rows.map((v) => String(v.id));

      for (const vId of verIds) {
        await db.batch(
          [
            {
              sql: `DELETE FROM question_answer_keys WHERE exam_version_id = ?`,
              args: [vId],
            },
            {
              sql: `DELETE FROM question_components WHERE exam_version_id = ?`,
              args: [vId],
            },
            {
              sql: `DELETE FROM exam_questions WHERE exam_version_id = ?`,
              args: [vId],
            },
            {
              sql: `DELETE FROM exam_question_groups WHERE exam_version_id = ?`,
              args: [vId],
            },
            {
              sql: `DELETE FROM exam_sections WHERE exam_version_id = ?`,
              args: [vId],
            },
            {
              sql: `DELETE FROM exam_asset_blobs WHERE asset_id IN (SELECT id FROM exam_assets WHERE exam_version_id = ?)`,
              args: [vId],
            },
            {
              sql: `DELETE FROM exam_assets WHERE exam_version_id = ?`,
              args: [vId],
            },
          ],
          'write'
        );
      }

      await db.batch(
        [
          {
            sql: `DELETE FROM exam_versions WHERE exam_id = ?`,
            args: [exId],
          },
          {
            sql: `DELETE FROM exams WHERE id = ?`,
            args: [exId],
          },
        ],
        'write'
      );

      permanentlyDeletedCount++;
    }

    await writeAuditLog({
      action: 'permanent_delete_exams',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: examIds[0],
      summary: `Xóa vĩnh viễn ${permanentlyDeletedCount} đề (giữ lại ${skippedWithAttempts.length} đề đã có học sinh làm để bảo toàn điểm số)`,
      details: { examIds, permanentlyDeletedCount, skippedWithAttempts },
    });

    metric('exams.lifecycle', permanentlyDeletedCount, { action: 'permanent_delete' });

    const msgParts: string[] = [];
    if (permanentlyDeletedCount > 0) {
      msgParts.push(`Đã xóa vĩnh viễn ${permanentlyDeletedCount} đề chưa có bài làm.`);
    }
    if (skippedWithAttempts.length > 0) {
      msgParts.push(
        `Giữ lại trong Thùng rác ${skippedWithAttempts.length} đề đã có học sinh làm (${skippedWithAttempts.join(
          ', '
        )}) để không làm mất kết quả học sinh.`
      );
    }

    return NextResponse.json({
      ok: true,
      permanentlyDeletedCount,
      skippedWithAttempts,
      message: msgParts.join(' '),
    });
  }

  return NextResponse.json({ error: 'Thao tác không hợp lệ.' }, { status: 400 });
}
