import type { InValue } from '@libsql/client';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import {
  extractGradeFromClassName,
  getDefaultGradeCurriculumMeta,
  normalizeGradeCode,
  resolveCurriculumIds,
} from '@/lib/curriculum';
import {
  getCurriculumCatalog,
  getCurriculumMetaMap,
  getDb,
  getSystemSettings,
} from '@/lib/db';
import {
  ALL_GRADE_CODES,
  PERIODIC_TERM_LABELS,
  type ContentCategory,
  type PeriodicTerm,
} from '@/lib/types';

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const SORT_ALLOWLIST: Record<string, string> = {
  submitted_at: 'ea.submitted_at',
  total_score: 'CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE COALESCE(er.total_score, 0) END',
  student_name: 'ea.student_name',
  class_name: 'ea.class_name',
  exam_title: 'e.title',
  attempt_number: 'ea.attempt_number',
};

export async function GET(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const db = await getDb();
  const [catalog, metaMap, settings] = await Promise.all([
    getCurriculumCatalog(),
    getCurriculumMetaMap(),
    getSystemSettings(),
  ]);

  const sp = req.nextUrl.searchParams;
  const grade = normalizeGradeCode(sp.get('grade') || '');
  const className = (sp.get('className') || '').trim();
  const rawCategory = (sp.get('contentCategory') || '').trim();
  const contentCategory: ContentCategory | '' =
    rawCategory === 'regular' || rawCategory === 'periodic' ? rawCategory : '';
  const periodicTerm = (sp.get('periodicTerm') || '').trim() as PeriodicTerm | '';
  const chapterIdParam = (sp.get('chapterId') || '').trim();
  const chapterNameParam = (sp.get('chapterName') || '').trim();
  const lessonIdParam = (sp.get('lessonId') || '').trim();
  const lessonNameParam = (sp.get('lessonName') || '').trim();
  const examId = (sp.get('examId') || '').trim();
  const studentQuery = (sp.get('studentQuery') || '').trim();
  const gradingStatus = (sp.get('gradingStatus') || '').trim();
  const format = (sp.get('format') || '').trim();
  const sortByRaw = (sp.get('sortBy') || 'submitted_at').trim();
  const sortDirRaw = (sp.get('sortDir') || 'desc').trim().toLowerCase();
  const sortCol = SORT_ALLOWLIST[sortByRaw] || SORT_ALLOWLIST.submitted_at;
  const sortDir = sortDirRaw === 'asc' ? 'ASC' : 'DESC';

  const page = Math.max(1, Number(sp.get('page') || '1'));
  const pageSize = Math.min(100, Math.max(10, Number(sp.get('pageSize') || '20')));

  // Resolve canonical chapter/lesson IDs & names from the shared PPCT catalog when grade + regular
  const resolvedHierarchy =
    grade && (chapterIdParam || chapterNameParam || lessonIdParam || lessonNameParam)
      ? resolveCurriculumIds({
          catalog,
          grade,
          chapterId: chapterIdParam || null,
          chapterName: chapterNameParam || null,
          lessonId: lessonIdParam || null,
          lessonName: lessonNameParam || null,
        })
      : null;

  const effectiveChapterId = resolvedHierarchy?.chapterId || chapterIdParam || '';
  const effectiveChapterName = resolvedHierarchy?.chapterName || chapterNameParam || '';
  const effectiveLessonId = resolvedHierarchy?.lessonId || lessonIdParam || '';
  const effectiveLessonName = resolvedHierarchy?.lessonName || lessonNameParam || '';

  // Unified WHERE conditions across attempts, summary, classBreakdown, mostMissed, and CSV export
  const conditions: string[] = [`ea.status != 'in_progress'`, `e.status != 'trashed'`];
  const args: InValue[] = [];

  if (grade) {
    conditions.push(`e.grade = ?`);
    args.push(grade);
  }
  if (className) {
    conditions.push(`ea.class_name = ?`);
    args.push(className);
  }
  if (contentCategory) {
    conditions.push(`e.content_category = ?`);
    args.push(contentCategory);
  }
  if (contentCategory === 'periodic' && periodicTerm) {
    conditions.push(`e.periodic_term = ?`);
    args.push(periodicTerm);
  }
  if (contentCategory !== 'periodic' && (effectiveChapterId || effectiveChapterName)) {
    if (effectiveChapterId && effectiveChapterName) {
      conditions.push(`(e.chapter_id = ? OR LOWER(e.chapter_name) = LOWER(?))`);
      args.push(effectiveChapterId, effectiveChapterName);
    } else if (effectiveChapterId) {
      conditions.push(`e.chapter_id = ?`);
      args.push(effectiveChapterId);
    } else {
      conditions.push(`LOWER(e.chapter_name) = LOWER(?)`);
      args.push(effectiveChapterName);
    }
  }
  if (contentCategory !== 'periodic' && (effectiveLessonId || effectiveLessonName)) {
    if (effectiveLessonId && effectiveLessonName) {
      conditions.push(`(e.lesson_id = ? OR LOWER(e.lesson_name) = LOWER(?))`);
      args.push(effectiveLessonId, effectiveLessonName);
    } else if (effectiveLessonId) {
      conditions.push(`e.lesson_id = ?`);
      args.push(effectiveLessonId);
    } else {
      conditions.push(`LOWER(e.lesson_name) = LOWER(?)`);
      args.push(effectiveLessonName);
    }
  }
  if (examId) {
    conditions.push(`ea.exam_id = ?`);
    args.push(examId);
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

  // CSV / Excel Export (UTF-8 BOM + context filter metadata block + filtered rows only)
  if (format === 'csv') {
    const exportRes = await db.execute({
      sql: `SELECT
              e.exam_code,
              e.title AS exam_title,
              e.grade,
              e.content_category,
              e.periodic_term,
              e.chapter_name,
              e.lesson_name,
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

    const examMetaRow = examId ? exportRes.rows[0] : null;
    const categoryLabel =
      contentCategory === 'regular'
        ? 'Kiểm tra thường xuyên'
        : contentCategory === 'periodic'
        ? 'Kiểm tra định kỳ'
        : 'Tất cả loại kiểm tra';
    const subScopeLabel =
      contentCategory === 'periodic'
        ? periodicTerm
          ? PERIODIC_TERM_LABELS[periodicTerm]
          : 'Tất cả các kỳ (GKI/CKI/GKII/CKII)'
        : [effectiveChapterName || 'Tất cả chương', effectiveLessonName || 'Tất cả bài'].join(' → ');

    const metaRows: string[][] = [
      ['Trung tâm', 'Trung tâm Toán An Phúc (An Phúc Education)'],
      ['Khối', grade ? (grade === 'TS10' ? 'Tuyển sinh vào 10' : grade === 'TNTHPT' ? 'Tốt nghiệp THPT' : `Toán ${grade}`) : 'Tất cả khối'],
      ['Lớp', className || 'Tất cả lớp trong phạm vi'],
      ['Loại kiểm tra', categoryLabel],
      ['Phạm vi chương trình', subScopeLabel],
      ['Đề kiểm tra', examId ? `${examMetaRow ? `${examMetaRow.exam_code} — ${examMetaRow.exam_title}` : examId}` : 'Tất cả đề phù hợp'],
      ['Tìm học sinh', studentQuery || 'Không lọc từ khóa'],
      ['Ngày xuất báo cáo', new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })],
      [],
    ];

    const header = [
      'STT',
      'Khối',
      'Loại kiểm tra',
      'Chương / Kỳ',
      'Bài học',
      'Mã đề',
      'Tên đề',
      'Phiên bản',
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

    const lines = [
      ...metaRows.map((r) => r.map(escapeCsvCell).join(',')),
      header.map(escapeCsvCell).join(','),
    ];

    exportRes.rows.forEach((r, idx) => {
      const total = Number(r.total_score || 0);
      const max = Number(r.max_score || 10) || 10;
      const scaled10 = Number(((total / max) * 10).toFixed(2));
      const statusLabel =
        String(r.grading_status) === 'pending_essay' ? 'Chờ chấm Tự luận' : 'Đã chấm xong';
      const catText =
        String(r.content_category) === 'periodic' ? 'Định kỳ' : 'Thường xuyên';
      const chOrTerm =
        String(r.content_category) === 'periodic'
          ? String(r.periodic_term || '')
          : String(r.chapter_name || '');
      lines.push(
        [
          idx + 1,
          r.grade,
          catText,
          chOrTerm,
          r.lesson_name || '',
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
    });

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ket-qua-${grade || 'all'}-${className || 'all'}-${stamp}.csv"`,
      },
    });
  }

  // Dynamic Filter Catalog Queries (always run with zero trash)
  const [
    allExamsMetaRes,
    attemptClassesRes,
    countRes,
    rowsRes,
    summaryRes,
    classStatsRes,
    mostMissedRes,
  ] = await Promise.all([
    db.execute({
      sql: `SELECT e.id, e.exam_code, e.title, e.grade, e.content_category, e.periodic_term,
                   e.chapter_id, e.chapter_name, e.lesson_id, e.lesson_name,
                   e.active_version_number, e.status,
                   (SELECT COUNT(*) FROM exam_attempts ea2 WHERE ea2.exam_id = e.id AND ea2.status != 'in_progress') AS attempt_count
            FROM exams e
            WHERE e.status != 'trashed'
            ORDER BY e.updated_at DESC`,
      args: [],
    }),
    db.execute({
      sql: `SELECT DISTINCT ea.class_name, e.grade
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
            WHERE ea.status != 'in_progress' AND e.status != 'trashed' AND ea.class_name IS NOT NULL`,
      args: [],
    }),
    db.execute({
      sql: `SELECT COUNT(*) AS total
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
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
              e.grade,
              e.content_category,
              e.periodic_term,
              e.chapter_id,
              e.chapter_name,
              e.lesson_id,
              e.lesson_name,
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
            ORDER BY ${sortCol} ${sortDir}, ea.submitted_at DESC
            LIMIT ? OFFSET ?`,
      args: [...args, pageSize, (page - 1) * pageSize],
    }),
    db.execute({
      sql: `SELECT
              COUNT(*) AS total_attempts,
              COUNT(DISTINCT COALESCE(NULLIF(TRIM(ea.student_id), ''), TRIM(ea.student_code) || '|' || TRIM(ea.class_name))) AS distinct_student_count,
              AVG(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS avg_scaled10,
              MAX(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS max_scaled10,
              SUM(CASE WHEN er.grading_status = 'pending_essay' THEN 1 ELSE 0 END) AS pending_essay_count
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
            LEFT JOIN exam_results er ON er.attempt_id = ea.id
            ${whereSql}`,
      args,
    }),
    db.execute({
      sql: `SELECT
              ea.class_name,
              COUNT(*) AS attempt_count,
              COUNT(DISTINCT COALESCE(NULLIF(TRIM(ea.student_id), ''), TRIM(ea.student_code) || '|' || TRIM(ea.class_name))) AS student_count,
              AVG(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS avg_scaled10,
              MAX(CASE WHEN er.max_score > 0 THEN (er.total_score * 10.0 / er.max_score) ELSE er.total_score END) AS max_scaled10,
              SUM(CASE WHEN er.grading_status = 'pending_essay' THEN 1 ELSE 0 END) AS pending_essay_count
            FROM exam_attempts ea
            JOIN exams e ON e.id = ea.exam_id
            LEFT JOIN exam_results er ON er.attempt_id = ea.id
            ${whereSql}
            GROUP BY ea.class_name
            ORDER BY ea.class_name ASC`,
      args,
    }),
    db.execute({
      sql: `SELECT
              eq.id AS question_id,
              eq.question_label,
              eq.question_type,
              eq.points AS max_points,
              es.part_label,
              e.id AS exam_id,
              e.exam_code,
              e.title AS exam_title,
              ev.id AS exam_version_id,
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
            LEFT JOIN exam_results er ON er.attempt_id = ea.id
            ${whereSql}
              AND eq.question_type != 'essay'
            GROUP BY e.id, ev.id, eq.id
            HAVING wrong_or_partial_count > 0
            ORDER BY (CAST(wrong_or_partial_count AS REAL) / COUNT(aa.id)) DESC, wrong_or_partial_count DESC
            LIMIT 12`,
      args,
    }),
  ]);

  // Build hierarchical Step 1..Step 5 options strictly from verified data + shared PPCT catalog
  const allExamsMeta = allExamsMetaRes.rows.map((r) => ({
    id: String(r.id),
    examCode: String(r.exam_code),
    title: String(r.title),
    grade: normalizeGradeCode(String(r.grade || '')),
    contentCategory: String(r.content_category || 'unclassified') as ContentCategory,
    periodicTerm: r.periodic_term ? (String(r.periodic_term) as PeriodicTerm) : null,
    chapterId: r.chapter_id ? String(r.chapter_id) : null,
    chapterName: r.chapter_name ? String(r.chapter_name) : null,
    lessonId: r.lesson_id ? String(r.lesson_id) : null,
    lessonName: r.lesson_name ? String(r.lesson_name) : null,
    versionNumber: Number(r.active_version_number || 1),
    status: String(r.status),
    attemptCount: Number(r.attempt_count || 0),
  }));

  // Step 1: Grades actually present in system settings classes or exams
  const activeGradeSet = new Set<string>();
  for (const cls of settings.classList || []) {
    const g = extractGradeFromClassName(cls);
    if (g) activeGradeSet.add(g);
  }
  for (const ex of allExamsMeta) {
    if (ex.grade) activeGradeSet.add(ex.grade);
  }
  const availableGrades = ALL_GRADE_CODES.filter((g) => activeGradeSet.has(g)).map((g) => {
    const meta = metaMap[g] || getDefaultGradeCurriculumMeta(g);
    const examCount = allExamsMeta.filter((e) => e.grade === g).length;
    return {
      grade: g,
      title: meta.title,
      ppctVerified: meta.ppctVerified,
      ppctStatusLabel: meta.ppctStatusLabel,
      examCount,
    };
  });

  // Step 2: Classes scoped strictly by selected grade
  const classCandidates = new Set<string>();
  for (const cls of settings.classList || []) {
    if (!grade || extractGradeFromClassName(cls) === grade) {
      classCandidates.add(cls);
    }
  }
  for (const r of attemptClassesRes.rows) {
    const cName = String(r.class_name || '').trim();
    const rowGrade = normalizeGradeCode(String(r.grade || ''));
    if (!cName) continue;
    if (!grade || rowGrade === grade || extractGradeFromClassName(cName) === grade) {
      classCandidates.add(cName);
    }
  }
  const availableClasses = Array.from(classCandidates).sort((a, b) =>
    a.localeCompare(b, 'vi', { numeric: true })
  );

  // Scoped exams after Step 1 (grade)
  const examsInGrade = grade ? allExamsMeta.filter((e) => e.grade === grade) : allExamsMeta;

  // Step 3: Categories count inside selected grade
  const categoryCounts = {
    regular: examsInGrade.filter((e) => e.contentCategory === 'regular').length,
    periodic: examsInGrade.filter((e) => e.contentCategory === 'periodic').length,
    total: examsInGrade.length,
  };

  // Step 4A: Chapters & Lessons from Unified PPCT Catalog (for Step 1 grade + Step 3 regular)
  const gradeCatalogChapters = grade ? catalog[grade] || [] : [];
  const availableChapters = gradeCatalogChapters.map((ch) => {
    const count = examsInGrade.filter(
      (e) =>
        e.contentCategory === 'regular' &&
        ((e.chapterId && ch.chapterId && e.chapterId === ch.chapterId) ||
          (e.chapterName && e.chapterName.toLowerCase() === ch.chapterName.toLowerCase()))
    ).length;
    return {
      chapterId: ch.chapterId || `CH${ch.chapterNumber}`,
      chapterNumber: ch.chapterNumber,
      chapterName: ch.chapterName,
      semester: ch.semester ?? null,
      examCount: count,
    };
  });

  const selectedChapterObj =
    grade && (effectiveChapterId || effectiveChapterName)
      ? gradeCatalogChapters.find(
          (ch) =>
            (effectiveChapterId && ch.chapterId === effectiveChapterId) ||
            (effectiveChapterName && ch.chapterName.toLowerCase() === effectiveChapterName.toLowerCase())
        )
      : undefined;

  const availableLessons = selectedChapterObj
    ? selectedChapterObj.lessons.map((les) => {
        const count = examsInGrade.filter(
          (e) =>
            e.contentCategory === 'regular' &&
            ((e.lessonId && les.lessonId && e.lessonId === les.lessonId) ||
              (e.lessonName && e.lessonName.toLowerCase() === les.lessonName.toLowerCase()))
        ).length;
        return {
          lessonId: les.lessonId || les.lessonCode,
          lessonCode: les.lessonCode,
          lessonName: les.lessonName,
          weeks: les.weeks || null,
          periods: les.periods ?? null,
          lessonType: les.lessonType || 'sgk',
          examCount: count,
        };
      })
    : [];

  // Step 4B: Periodic Terms
  const availablePeriodicTerms = (['GKI', 'CKI', 'GKII', 'CKII'] as PeriodicTerm[]).map((term) => ({
    term,
    label: PERIODIC_TERM_LABELS[term],
    examCount: examsInGrade.filter(
      (e) => e.contentCategory === 'periodic' && e.periodicTerm === term
    ).length,
  }));

  // Step 5: Exams strictly filtered by Steps 1, 3, 4 (never listing exams from other grades/chapters/lessons)
  const filteredAvailableExams = examsInGrade.filter((e) => {
    if (contentCategory && e.contentCategory !== contentCategory) return false;
    if (contentCategory === 'periodic' && periodicTerm && e.periodicTerm !== periodicTerm) {
      return false;
    }
    if (contentCategory !== 'periodic') {
      if (effectiveChapterId || effectiveChapterName) {
        const chMatch =
          (effectiveChapterId && e.chapterId === effectiveChapterId) ||
          (effectiveChapterName &&
            e.chapterName &&
            e.chapterName.toLowerCase() === effectiveChapterName.toLowerCase());
        if (!chMatch) return false;
      }
      if (effectiveLessonId || effectiveLessonName) {
        const lesMatch =
          (effectiveLessonId && e.lessonId === effectiveLessonId) ||
          (effectiveLessonName &&
            e.lessonName &&
            e.lessonName.toLowerCase() === effectiveLessonName.toLowerCase());
        if (!lesMatch) return false;
      }
    }
    return true;
  });

  const total = Number(countRes.rows[0]?.total || 0);
  const sumRow = summaryRes.rows[0] || {};

  return NextResponse.json({
    items: rowsRes.rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    appliedScope: {
      grade,
      className,
      contentCategory,
      periodicTerm,
      chapterId: effectiveChapterId,
      chapterName: effectiveChapterName,
      lessonId: effectiveLessonId,
      lessonName: effectiveLessonName,
      examId,
      studentQuery,
      gradingStatus,
      sortBy: sortByRaw,
      sortDir: sortDir.toLowerCase(),
    },
    curriculumMeta: grade ? metaMap[grade] || getDefaultGradeCurriculumMeta(grade) : null,
    summary: {
      totalAttempts: Number(sumRow.total_attempts || 0),
      distinctStudentCount: Number(sumRow.distinct_student_count || 0),
      avgScaled10: Number(Number(sumRow.avg_scaled10 || 0).toFixed(2)),
      maxScaled10: Number(Number(sumRow.max_scaled10 || 0).toFixed(2)),
      pendingEssayCount: Number(sumRow.pending_essay_count || 0),
    },
    classBreakdown: classStatsRes.rows.map((c) => ({
      className: String(c.class_name),
      attemptCount: Number(c.attempt_count || 0),
      studentCount: Number(c.student_count || 0),
      avgScaled10: Number(Number(c.avg_scaled10 || 0).toFixed(2)),
      maxScaled10: Number(Number(c.max_scaled10 || 0).toFixed(2)),
      pendingEssayCount: Number(c.pending_essay_count || 0),
    })),
    mostMissedQuestions: mostMissedRes.rows.map((m) => {
      const answered = Number(m.total_answered || 1);
      const wrong = Number(m.wrong_or_partial_count || 0);
      const maxPts = Number(m.max_points || 0);
      const avgEarned = Number(m.avg_earned_points || 0);
      return {
        questionId: String(m.question_id),
        partLabel: String(m.part_label),
        questionLabel: String(m.question_label),
        questionType: String(m.question_type),
        examId: String(m.exam_id),
        examCode: String(m.exam_code),
        examTitle: String(m.exam_title),
        versionNumber: Number(m.version_number),
        totalAnswered: answered,
        wrongCount: wrong,
        wrongRatePercent: Math.round((wrong / answered) * 100),
        avgEarnedPoints: Number(avgEarned.toFixed(2)),
        avgLostPoints: Number(Math.max(0, maxPts - avgEarned).toFixed(2)),
        maxPoints: maxPts,
      };
    }),
    filterOptions: {
      grades: availableGrades,
      classes: availableClasses,
      categoryCounts,
      chapters: availableChapters,
      lessons: availableLessons,
      periodicTerms: availablePeriodicTerms,
      exams: filteredAvailableExams,
    },
    // Backward compatibility alias
    availableExams: filteredAvailableExams.map((e) => ({
      id: e.id,
      exam_code: e.examCode,
      title: e.title,
      grade: e.grade,
    })),
  });
}
