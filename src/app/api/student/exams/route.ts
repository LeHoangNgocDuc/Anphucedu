import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import { getStudentSession } from '@/lib/auth';
import {
  getCurriculumCatalog,
  getDb,
  getSystemSettings,
} from '@/lib/db';
import {
  ALL_GRADE_CODES,
  type ContentCategory,
  type PeriodicTerm,
} from '@/lib/types';

export async function GET(req: NextRequest) {
  const startedAt = performance.now();
  const [db, settings, catalog, studentSession] = await Promise.all([
    getDb(),
    getSystemSettings(),
    getCurriculumCatalog(),
    getStudentSession(),
  ]);

  const sp = req.nextUrl.searchParams;
  const grade = (sp.get('grade') || '').trim();
  const contentCategory = (sp.get('contentCategory') || '').trim();
  const periodicTerm = (sp.get('periodicTerm') || '').trim();
  const chapterName = (sp.get('chapterName') || '').trim();
  const lessonName = (sp.get('lessonName') || '').trim();
  const q = (sp.get('q') || '').trim().toLowerCase();

  const nowIso = new Date().toISOString();

  // Fetch all published exams once so we can build accurate non-empty chapter/lesson trees
  // (ensuring students NEVER see trashed/draft exams or empty chapters/lessons!)
  const rowsRes = await db.execute({
    sql: `SELECT
            e.id,
            e.exam_code,
            e.title,
            e.subject,
            e.grade,
            e.content_category,
            e.periodic_term,
            e.chapter_name,
            e.lesson_name,
            e.semester,
            e.topic,
            e.duration_minutes,
            e.active_version_number,
            e.allow_retake,
            e.enable_essay,
            e.open_at,
            e.close_at,
            e.school_header,
            e.created_at,
            e.updated_at,
            COALESCE(
              (SELECT ij.batch_id FROM import_jobs ij
               WHERE ij.exam_version_id = e.current_version_id AND ij.batch_id IS NOT NULL
               ORDER BY ij.created_at DESC LIMIT 1),
              (SELECT ij.batch_id FROM import_jobs ij
               WHERE ij.exam_id = e.id AND ij.batch_id IS NOT NULL
               ORDER BY ij.created_at ASC LIMIT 1)
            ) AS upload_batch_id,
            COALESCE(
              (SELECT ib.created_at FROM import_batches ib
               JOIN import_jobs ij ON ij.batch_id = ib.id
               WHERE ij.exam_version_id = e.current_version_id
               ORDER BY ij.created_at DESC LIMIT 1),
              (SELECT ib.created_at FROM import_batches ib
               JOIN import_jobs ij ON ij.batch_id = ib.id
               WHERE ij.exam_id = e.id
               ORDER BY ij.created_at ASC LIMIT 1),
              e.created_at
            ) AS uploaded_at,
            (SELECT COUNT(*) FROM exam_questions eq
             WHERE eq.exam_version_id = e.current_version_id
               AND (e.enable_essay = 1 OR eq.question_type != 'essay')) AS active_question_count,
            (SELECT SUM(eq.points) FROM exam_questions eq
             WHERE eq.exam_version_id = e.current_version_id
               AND (e.enable_essay = 1 OR eq.question_type != 'essay')) AS active_total_points
          FROM exams e
          WHERE e.status = 'published'
          ORDER BY CAST(COALESCE(NULLIF(e.grade, ''), '99') AS INTEGER) ASC, e.updated_at DESC`,
    args: [],
  });

  // Query all attempt statuses for the signed-in student so Đã làm / Chưa làm is 100% accurate across all exams
  const attemptStatusByExam = new Map<string, 'done' | 'in_progress'>();
  if (studentSession) {
    const allAttStatusRes = await db.execute({
      sql: `SELECT exam_id, status FROM exam_attempts WHERE student_id = ?`,
      args: [studentSession.studentId],
    });
    for (const row of allAttStatusRes.rows) {
      const exId = String(row.exam_id);
      const st = String(row.status);
      if (st !== 'in_progress') {
        attemptStatusByExam.set(exId, 'done');
      } else if (!attemptStatusByExam.has(exId)) {
        attemptStatusByExam.set(exId, 'in_progress');
      }
    }
  }

  const rawPublished = rowsRes.rows
    .filter((r) => {
      if (r.open_at && String(r.open_at) > nowIso) return false;
      if (r.close_at && String(r.close_at) < nowIso) return false;
      return true;
    })
    .map((r) => {
      const id = String(r.id);
      const uploadedAt = String(r.uploaded_at || r.created_at || r.updated_at || nowIso);
      const uploadBatchKey = r.upload_batch_id ? String(r.upload_batch_id) : `exam_${id}`;
      return {
        id,
        examCode: String(r.exam_code),
        title: String(r.title),
        subject: String(r.subject || 'Toán'),
        grade: String(r.grade || ''),
        contentCategory: String(r.content_category || 'unclassified') as ContentCategory,
        periodicTerm: r.periodic_term ? (String(r.periodic_term) as PeriodicTerm) : null,
        chapterName: r.chapter_name ? String(r.chapter_name) : null,
        lessonName: r.lesson_name ? String(r.lesson_name) : null,
        semester: String(r.semester || ''),
        topic: String(r.topic || ''),
        durationMinutes: Number(r.duration_minutes || 60),
        versionNumber: Number(r.active_version_number || 1),
        allowRetake: Number(r.allow_retake) === 1,
        enableEssay: Number(r.enable_essay) === 1,
        questionCount: Number(r.active_question_count || 0),
        totalPoints: Number(Number(r.active_total_points || 10).toFixed(2)),
        schoolHeader: r.school_header ? String(r.school_header) : null,
        closeAt: r.close_at ? String(r.close_at) : null,
        uploadedAt,
        uploadBatchKey,
        attemptStatus: (attemptStatusByExam.get(id) || 'not_started') as
          | 'done'
          | 'in_progress'
          | 'not_started',
      };
    });

  // Compute sequential upload rounds ("Lần 1, Lần 2, Lần 3...") per grade in chronological upload order
  const batchMetaByGrade = new Map<
    string,
    Map<string, { earliestAt: string; round: number }>
  >();
  for (const ex of rawPublished) {
    const gKey = ex.grade || '__OTHER__';
    let gMap = batchMetaByGrade.get(gKey);
    if (!gMap) {
      gMap = new Map();
      batchMetaByGrade.set(gKey, gMap);
    }
    const cur = gMap.get(ex.uploadBatchKey);
    if (!cur || ex.uploadedAt < cur.earliestAt) {
      gMap.set(ex.uploadBatchKey, { earliestAt: ex.uploadedAt, round: 1 });
    }
  }
  for (const gMap of batchMetaByGrade.values()) {
    const sortedBatches = Array.from(gMap.entries()).sort((a, b) =>
      a[1].earliestAt !== b[1].earliestAt
        ? a[1].earliestAt.localeCompare(b[1].earliestAt)
        : a[0].localeCompare(b[0])
    );
    sortedBatches.forEach(([bKey, meta], idx) => {
      gMap.set(bKey, { earliestAt: meta.earliestAt, round: idx + 1 });
    });
  }

  const allActivePublished = rawPublished.map((ex) => {
    const gKey = ex.grade || '__OTHER__';
    const bMeta = batchMetaByGrade.get(gKey)?.get(ex.uploadBatchKey);
    return {
      ...ex,
      uploadRound: bMeta?.round || 1,
      batchUploadedAt: bMeta?.earliestAt || ex.uploadedAt,
    };
  });

  // Build non-empty filter metadata per grade so UI hides empty chapters/lessons automatically
  const filterTree: Record<
    string,
    {
      totalCount: number;
      regularCount: number;
      periodicCount: number;
      periodicCounts: Record<PeriodicTerm, number>;
      chapters: Array<{
        chapterName: string;
        examCount: number;
        lessons: Array<{ lessonName: string; examCount: number }>;
      }>;
    }
  > = {};

  for (const g of ALL_GRADE_CODES) {
    const gradeExams = allActivePublished.filter((ex) => ex.grade === g);
    const regularExams = gradeExams.filter((ex) => ex.contentCategory === 'regular');
    const periodicExams = gradeExams.filter((ex) => ex.contentCategory === 'periodic');

    const periodicCounts: Record<PeriodicTerm, number> = {
      GKI: 0,
      CKI: 0,
      GKII: 0,
      CKII: 0,
    };
    for (const pe of periodicExams) {
      if (pe.periodicTerm && periodicCounts[pe.periodicTerm] !== undefined) {
        periodicCounts[pe.periodicTerm]++;
      }
    }

    // Group non-empty chapters & lessons ordered according to Unified Curriculum Catalog
    const catalogChapters = catalog[g] || [];
    const chapOrder = new Map<string, number>();
    const lessonOrderByChap = new Map<string, Map<string, number>>();
    catalogChapters.forEach((cc, cIdx) => {
      chapOrder.set(cc.chapterName, cIdx);
      const lMap = new Map<string, number>();
      cc.lessons.forEach((ll, lIdx) => lMap.set(ll.lessonName, lIdx));
      lessonOrderByChap.set(cc.chapterName, lMap);
    });

    const chapBuckets = new Map<
      string,
      { count: number; lessons: Map<string, number> }
    >();
    for (const re of regularExams) {
      if (!re.chapterName) continue;
      const bucket = chapBuckets.get(re.chapterName) || {
        count: 0,
        lessons: new Map<string, number>(),
      };
      bucket.count++;
      if (re.lessonName) {
        bucket.lessons.set(re.lessonName, (bucket.lessons.get(re.lessonName) || 0) + 1);
      }
      chapBuckets.set(re.chapterName, bucket);
    }

    const sortedChapters = Array.from(chapBuckets.entries())
      .filter(([, b]) => b.count > 0)
      .sort((a, b) => {
        const oa = chapOrder.get(a[0]) ?? 999;
        const ob = chapOrder.get(b[0]) ?? 999;
        return oa !== ob ? oa - ob : a[0].localeCompare(b[0], 'vi');
      })
      .map(([cName, b]) => {
        const lOrder = lessonOrderByChap.get(cName);
        const sortedLessons = Array.from(b.lessons.entries())
          .filter(([, cnt]) => cnt > 0)
          .sort((la, lb) => {
            const oa = lOrder?.get(la[0]) ?? 999;
            const ob = lOrder?.get(lb[0]) ?? 999;
            return oa !== ob ? oa - ob : la[0].localeCompare(lb[0], 'vi');
          })
          .map(([lName, examCount]) => ({ lessonName: lName, examCount }));

        return {
          chapterName: cName,
          examCount: b.count,
          lessons: sortedLessons,
        };
      });

    filterTree[g] = {
      totalCount: gradeExams.length,
      regularCount: regularExams.length,
      periodicCount: periodicExams.length,
      periodicCounts,
      chapters: sortedChapters,
    };
  }

  // Apply student's step-by-step filter + quick search
  const exams = allActivePublished.filter((ex) => {
    if (grade && ex.grade !== grade) return false;
    if (contentCategory === 'regular') {
      if (ex.contentCategory !== 'regular') return false;
      if (chapterName && ex.chapterName !== chapterName) return false;
      if (lessonName && lessonName !== '__ALL__' && ex.lessonName !== lessonName) return false;
    } else if (contentCategory === 'periodic') {
      if (ex.contentCategory !== 'periodic') return false;
      if (periodicTerm && ex.periodicTerm !== periodicTerm) return false;
    }
    if (q) {
      const hay = `${ex.title} ${ex.examCode} ${ex.chapterName || ''} ${ex.lessonName || ''} ${ex.topic}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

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

  metric('student.catalog_viewed', 1, { filtered: grade ? 'yes' : 'no' });
  metric('student.catalog_latency_ms', performance.now() - startedAt);

  return NextResponse.json({
    exams,
    totalPublishedCount: allActivePublished.length,
    filterTree,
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
