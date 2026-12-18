import { NextResponse, type NextRequest } from 'next/server';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { getTeacherSession } from '@/lib/auth';
import {
  getDefaultGradeCurriculumMeta,
  normalizeGradeCode,
  resolveCurriculumIds,
  stripDiacritics,
} from '@/lib/curriculum';
import {
  getCurriculumCatalog,
  getCurriculumMetaMap,
  getDb,
  saveGradePpctOverride,
  writeAuditLog,
} from '@/lib/db';
import {
  PERIODIC_TERM_LABELS,
  type ContentCategory,
  type CurriculumChapter,
  type CurriculumLesson,
  type PeriodicTerm,
} from '@/lib/types';

export interface PpctAuditIssue {
  examId: string;
  examCode: string;
  title: string;
  grade: string;
  contentCategory: ContentCategory;
  periodicTerm: string | null;
  chapterName: string | null;
  lessonName: string | null;
  chapterId: string | null;
  lessonId: string | null;
  issueType:
    | 'unclassified'
    | 'missing_lesson_id'
    | 'chapter_not_in_ppct'
    | 'lesson_not_in_ppct'
    | 'misplaced_periodic'
    | 'duplicate_metadata'
    | 'unverified_grade_ppct';
  severity: 'error' | 'warning' | 'info';
  message: string;
  suggestedChapterId?: string | null;
  suggestedChapterName?: string | null;
  suggestedLessonId?: string | null;
  suggestedLessonName?: string | null;
  confidence?: 'exact' | 'needs_review';
}

function parseDocxTablesToTextRows(xmlText: string): string[][] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    trimValues: true,
  });
  const doc = parser.parse(xmlText) as Record<string, unknown>;
  const body = (doc?.document as Record<string, unknown> | undefined)?.body as Record<string, unknown> | undefined;
  const rawTables = body?.tbl;
  const tables = Array.isArray(rawTables) ? rawTables : rawTables ? [rawTables] : [];
  const rowsOut: string[][] = [];

  function extractText(node: unknown): string {
    if (node == null) return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractText).join(' ');
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (obj.t !== undefined) return extractText(obj.t);
      return Object.values(obj).map(extractText).join(' ');
    }
    return '';
  }

  for (const tbl of tables) {
    const rawRows = (tbl as Record<string, unknown>)?.tr;
    const trList = Array.isArray(rawRows) ? rawRows : rawRows ? [rawRows] : [];
    for (const tr of trList) {
      const rawCells = (tr as Record<string, unknown>)?.tc;
      const tcList = Array.isArray(rawCells) ? rawCells : rawCells ? [rawCells] : [];
      const cells = tcList.map((tc) => extractText(tc).replace(/\s+/g, ' ').trim());
      if (cells.some(Boolean)) rowsOut.push(cells);
    }
  }
  return rowsOut;
}

function parseUploadedPpctToChapters(params: {
  grade: string;
  rows: string[][];
}): CurriculumChapter[] {
  const grade = normalizeGradeCode(params.grade);
  const prefix = grade === 'TS10' || grade === 'TNTHPT' ? grade : `M${grade}`;
  const chapters = new Map<number, CurriculumChapter>();
  let curChapNum = 1;

  for (const row of params.rows) {
    const joined = row.join(' | ').replace(/\s+/g, ' ').trim();
    if (!joined) continue;
    // Skip table headers
    if (/^(stt|tuần|tháng|bài học|tên bài)/i.test(row[0] || '') || /\bsố tiết\b/i.test(joined)) continue;

    // Detect explicit Chapter row
    const chapMatch = joined.match(/chương\s*(i{1,3}v?|vi{0,3}|ix|x|\d{1,2})\s*[:.\-–]?\s*(.*)/i);
    const romanMap: Record<string, number> = { i:1, ii:2, iii:3, iv:4, v:5, vi:6, vii:7, viii:8, ix:9, x:10 };
    if (chapMatch && !/^bài tập cuối chương/i.test(joined)) {
      const cNum = romanMap[chapMatch[1].toLowerCase()] || Number(chapMatch[1]) || curChapNum;
      curChapNum = cNum;
      const title = chapMatch[2]?.split('|')[0]?.trim();
      if (!chapters.has(cNum)) {
        chapters.set(cNum, {
          chapterId: `${prefix}-C${String(cNum).padStart(2, '0')}`,
          chapterNumber: cNum,
          chapterName: title ? `Chương ${cNum}. ${title}` : `Chương ${cNum}`,
          ppctVerified: true,
          lessons: [],
        });
      }
      if (!/\bbài\s*\d+/i.test(joined)) continue;
    }

    // Pick candidate lesson cell (typically longest text column with "Bài" or teaching title)
    const candidate =
      row.find((c) => /^bài\s*\d+|^luyện tập|^ôn tập|^hđthtn|^hoạt động/i.test(c)) ||
      row.slice().sort((a, b) => b.length - a.length)[0] ||
      '';
    const title = candidate.replace(/\s*\((?:tiết|t)\s*\d+\)\s*/gi, '').trim();
    if (!title || title.length < 4 || /^(công ty|cộng hòa|vĩnh trường|giáo viên|phòng học|tổng)/i.test(title)) {
      continue;
    }
    if (/^(kiểm tra định|trả bài kiểm tra)/i.test(title)) continue;

    if (!chapters.has(curChapNum)) {
      chapters.set(curChapNum, {
        chapterId: `${prefix}-C${String(curChapNum).padStart(2, '0')}`,
        chapterNumber: curChapNum,
        chapterName: `Chương ${curChapNum}`,
        ppctVerified: true,
        lessons: [],
      });
    }
    const ch = chapters.get(curChapNum)!;
    if (!ch.lessons.some((l) => l.lessonName.toLowerCase() === title.toLowerCase())) {
      const bm = title.match(/^bài\s*(\d+)/i);
      const isBtcc = /cuối chương/i.test(title);
      const code = bm ? `B${bm[1]}` : isBtcc ? 'BTCC' : `L${ch.lessons.length + 1}`;
      ch.lessons.push({
        lessonId: `${ch.chapterId}-${code}`,
        lessonCode: code,
        lessonName: title,
        lessonType: bm ? 'sgk' : isBtcc ? 'review' : /hoạt động|hđthtn/i.test(title) ? 'activity' : 'practice',
      });
    }
    const endMatch = title.match(/cuối\s*chương\s*(i{1,3}v?|vi{0,3}|ix|x|\d{1,2})/i);
    if (endMatch) {
      const doneNum = romanMap[endMatch[1].toLowerCase()] || Number(endMatch[1]) || curChapNum;
      curChapNum = doneNum + 1;
    }
  }

  return Array.from(chapters.values()).sort((a, b) => a.chapterNumber - b.chapterNumber);
}

export async function GET() {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const db = await getDb();
  const [catalog, metaMap, examsRes] = await Promise.all([
    getCurriculumCatalog(),
    getCurriculumMetaMap(),
    db.execute({
      sql: `SELECT id, exam_code, title, grade, content_category, periodic_term,
                   chapter_name, lesson_name, curriculum_id, chapter_id, lesson_id, scope_note, status
            FROM exams
            WHERE status != 'trashed'
            ORDER BY grade ASC, created_at DESC`,
      args: [],
    }),
  ]);

  const issues: PpctAuditIssue[] = [];
  const examCountByGrade = new Map<string, number>();
  const issueCountByGrade = new Map<string, number>();
  const metaDupTracker = new Map<string, string>();
  let exactBackfillReadyCount = 0;

  for (const row of examsRes.rows) {
    const examId = String(row.id);
    const examCode = String(row.exam_code);
    const title = String(row.title);
    const grade = normalizeGradeCode(String(row.grade || ''));
    const contentCategory = String(row.content_category || 'unclassified') as ContentCategory;
    const periodicTerm = row.periodic_term ? String(row.periodic_term) : null;
    const chapterName = row.chapter_name ? String(row.chapter_name) : null;
    const lessonName = row.lesson_name ? String(row.lesson_name) : null;
    const chapterId = row.chapter_id ? String(row.chapter_id) : null;
    const lessonId = row.lesson_id ? String(row.lesson_id) : null;

    if (grade) examCountByGrade.set(grade, (examCountByGrade.get(grade) || 0) + 1);
    const gradeMeta = grade ? metaMap[grade] || getDefaultGradeCurriculumMeta(grade) : null;

    // Duplicate metadata detection
    const dupKey = `${grade}|${contentCategory}|${periodicTerm || ''}|${chapterName || ''}|${lessonName || ''}|${stripDiacritics(title)}`;
    if (metaDupTracker.has(dupKey)) {
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'duplicate_metadata',
        severity: 'warning',
        message: `Trùng metadata với đề mã ${metaDupTracker.get(dupKey)}.`,
      });
      if (grade) issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
    } else {
      metaDupTracker.set(dupKey, examCode);
    }

    if (contentCategory === 'unclassified' || !grade) {
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'unclassified',
        severity: 'error',
        message: !grade ? 'Thiếu thông tin Khối lớp.' : 'Chưa phân loại Kiểm tra thường xuyên / Định kỳ (CHƯA XÁC ĐỊNH VỊ TRÍ PPCT).',
        confidence: 'needs_review',
      });
      if (grade) issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
      continue;
    }

    if (contentCategory === 'periodic') {
      if (chapterName || lessonName) {
        issues.push({
          examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
          issueType: 'misplaced_periodic',
          severity: 'warning',
          message: 'Đề kiểm tra định kỳ vẫn đang gắn tên Chương/Bài thường xuyên; nên gỡ liên kết bài SGK.',
          confidence: 'exact',
        });
        issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
      }
      continue;
    }

    // Regular exam checks
    if (/(?:GKI|CKI|GKII|CKII|GIỮA\s*(?:HỌC\s*)?K[ÌỲ]|CUỐI\s*(?:HỌC\s*)?K[ÌỲ])/i.test(title)) {
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'misplaced_periodic',
        severity: 'warning',
        message: 'Tiêu đề đề có dấu hiệu Kiểm tra định kỳ (GKI/CKI/GKII/CKII) nhưng đang xếp ở Kiểm tra thường xuyên.',
        confidence: 'needs_review',
      });
      issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
    }

    const resolved = resolveCurriculumIds({
      catalog,
      grade,
      chapterId,
      chapterName,
      lessonId,
      lessonName,
    });

    if (!chapterName || !resolved.exactChapterMatch) {
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'chapter_not_in_ppct',
        severity: 'error',
        message: !chapterName
          ? 'Đề thường xuyên chưa có Chương (CHƯA XÁC ĐỊNH VỊ TRÍ PPCT).'
          : `Chương "${chapterName}" không khớp danh mục PPCT Toán ${grade}.`,
        confidence: 'needs_review',
      });
      issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
      continue;
    }

    if (!lessonName || !resolved.exactLessonMatch) {
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'lesson_not_in_ppct',
        severity: 'warning',
        message: !lessonName
          ? 'Đề chưa gắn Bài học cụ thể (CHƯA XÁC ĐỊNH VỊ TRÍ PPCT).'
          : `Bài "${lessonName}" chưa khớp tên bài chuẩn PPCT trong ${resolved.chapterName}.`,
        suggestedChapterId: resolved.chapterId,
        suggestedChapterName: resolved.chapterName,
        confidence: 'needs_review',
      });
      issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
      continue;
    }

    if (!chapterId || !lessonId || chapterId !== resolved.chapterId || lessonId !== resolved.lessonId) {
      exactBackfillReadyCount += 1;
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'missing_lesson_id',
        severity: 'info',
        message: 'Tên Chương/Bài khớp 100% PPCT nhưng đề chưa lưu đủ mã ổn định (chapter_id / lesson_id).',
        suggestedChapterId: resolved.chapterId,
        suggestedChapterName: resolved.chapterName,
        suggestedLessonId: resolved.lessonId,
        suggestedLessonName: resolved.lessonName,
        confidence: 'exact',
      });
      issueCountByGrade.set(grade, (issueCountByGrade.get(grade) || 0) + 1);
    } else if (gradeMeta && !gradeMeta.ppctVerified) {
      // Grade itself lacks verified PPCT warning
      issues.push({
        examId, examCode, title, grade, contentCategory, periodicTerm, chapterName, lessonName, chapterId, lessonId,
        issueType: 'unverified_grade_ppct',
        severity: 'info',
        message: `Khối ${grade}: ${gradeMeta.ppctStatusLabel} — đang dùng danh mục hiện hành.`,
        confidence: 'exact',
      });
    }
  }

  const gradeSummary = Object.keys(catalog).map((g) => {
    const chaps = catalog[g] || [];
    const meta = metaMap[g] || getDefaultGradeCurriculumMeta(g);
    return {
      ...meta,
      chapterCount: chaps.length,
      lessonCount: chaps.reduce((s, c) => s + c.lessons.length, 0),
      examCount: examCountByGrade.get(g) || 0,
      issueCount: issueCountByGrade.get(g) || 0,
    };
  });

  return NextResponse.json({
    gradeSummary,
    issues,
    exactBackfillReadyCount,
    totalExamsScanned: examsRes.rows.length,
  });
}

export async function PATCH(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const action = String(body.action || '');
  const db = await getDb();
  const now = new Date().toISOString();

  if (action === 'assign_exam') {
    const examId = String(body.examId || '');
    const grade = normalizeGradeCode(String(body.grade || ''));
    const contentCategory = String(body.contentCategory || 'regular') as ContentCategory;
    const periodicTerm = body.periodicTerm ? (String(body.periodicTerm) as PeriodicTerm) : null;
    const chapterId = body.chapterId ? String(body.chapterId) : null;
    const chapterName = body.chapterName ? String(body.chapterName).trim() : null;
    const lessonId = body.lessonId ? String(body.lessonId) : null;
    const lessonName = body.lessonName ? String(body.lessonName).trim() : null;
    const scopeNote = body.scopeNote ? String(body.scopeNote).trim() : null;

    if (!examId || !grade) {
      return NextResponse.json({ error: 'Thiếu mã đề hoặc khối lớp.' }, { status: 400 });
    }

    const catalog = await getCurriculumCatalog();
    if (contentCategory === 'periodic') {
      if (!periodicTerm) {
        return NextResponse.json({ error: 'Đề định kỳ cần chọn kỳ GKI/CKI/GKII/CKII.' }, { status: 400 });
      }
      const meta = getDefaultGradeCurriculumMeta(grade);
      await db.execute({
        sql: `UPDATE exams
              SET grade = ?, content_category = 'periodic', periodic_term = ?,
                  chapter_name = NULL, lesson_name = NULL, chapter_id = NULL, lesson_id = NULL,
                  curriculum_id = ?, scope_note = ?, semester = ?, topic = ?, updated_at = ?
              WHERE id = ?`,
        args: [
          grade,
          periodicTerm,
          meta.curriculumId,
          scopeNote,
          PERIODIC_TERM_LABELS[periodicTerm],
          PERIODIC_TERM_LABELS[periodicTerm],
          now,
          examId,
        ],
      });
    } else {
      const resolved = resolveCurriculumIds({
        catalog,
        grade,
        chapterId,
        chapterName,
        lessonId,
        lessonName,
      });
      await db.execute({
        sql: `UPDATE exams
              SET grade = ?, content_category = 'regular', periodic_term = NULL,
                  curriculum_id = ?, chapter_id = ?, chapter_name = ?,
                  lesson_id = ?, lesson_name = ?, scope_note = ?,
                  semester = 'Ôn tập thường xuyên', topic = ?, updated_at = ?
              WHERE id = ?`,
        args: [
          grade,
          resolved.curriculumId,
          resolved.chapterId,
          resolved.chapterName,
          resolved.lessonId,
          resolved.lessonName,
          scopeNote,
          resolved.lessonName || resolved.chapterName || 'Ôn tập thường xuyên',
          now,
          examId,
        ],
      });
    }

    await writeAuditLog({
      action: 'ppct_assign_exam',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'exam',
      targetId: examId,
      summary: `Chuẩn hóa vị trí PPCT cho đề ${examId} -> Khối ${grade} (${contentCategory})`,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === 'apply_exact_backfill') {
    const catalog = await getCurriculumCatalog();
    const res = await db.execute({
      sql: `SELECT id, grade, content_category, chapter_name, lesson_name, curriculum_id, chapter_id, lesson_id
            FROM exams WHERE status != 'trashed'`,
      args: [],
    });
    let updatedCount = 0;
    for (const row of res.rows) {
      const g = normalizeGradeCode(String(row.grade || ''));
      const cat = String(row.content_category || 'unclassified');
      if (!g) continue;
      if (cat === 'periodic') {
        const meta = getDefaultGradeCurriculumMeta(g);
        if (String(row.curriculum_id || '') !== meta.curriculumId || row.chapter_name || row.lesson_name) {
          await db.execute({
            sql: `UPDATE exams
                  SET curriculum_id = ?, chapter_name = NULL, lesson_name = NULL, chapter_id = NULL, lesson_id = NULL, updated_at = ?
                  WHERE id = ?`,
            args: [meta.curriculumId, now, String(row.id)],
          });
          updatedCount += 1;
        }
      } else if (cat === 'regular') {
        const resolved = resolveCurriculumIds({
          catalog,
          grade: g,
          chapterName: row.chapter_name ? String(row.chapter_name) : null,
          lessonName: row.lesson_name ? String(row.lesson_name) : null,
        });
        if (resolved.exactChapterMatch && resolved.exactLessonMatch) {
          await db.execute({
            sql: `UPDATE exams
                  SET curriculum_id = ?, chapter_id = ?, chapter_name = ?, lesson_id = ?, lesson_name = ?, updated_at = ?
                  WHERE id = ?`,
            args: [
              resolved.curriculumId,
              resolved.chapterId,
              resolved.chapterName,
              resolved.lessonId,
              resolved.lessonName,
              now,
              String(row.id),
            ],
          });
          updatedCount += 1;
        }
      }
    }

    await writeAuditLog({
      action: 'ppct_exact_backfill',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'curriculum',
      summary: `Đồng bộ mã định danh PPCT cho ${updatedCount} đề khớp chính xác`,
    });
    return NextResponse.json({ ok: true, updatedCount });
  }

  if (action === 'upload_ppct') {
    const grade = normalizeGradeCode(String(body.grade || ''));
    const sourceLabel = String(body.ppctSource || 'PPCT giáo viên tải lên').trim();
    const previewOnly = Boolean(body.previewOnly);
    if (!grade) {
      return NextResponse.json({ error: 'Vui lòng chọn khối lớp để nạp PPCT.' }, { status: 400 });
    }

    let chapters: CurriculumChapter[] = [];
    if (Array.isArray(body.chapters)) {
      chapters = body.chapters as CurriculumChapter[];
    } else if (typeof body.docxBase64 === 'string' && body.docxBase64.length > 0) {
      const buf = Buffer.from(body.docxBase64, 'base64');
      const zip = await JSZip.loadAsync(buf);
      const docXml = await zip.file('word/document.xml')?.async('string');
      if (!docXml) {
        return NextResponse.json({ error: 'Tệp .docx không có word/document.xml hợp lệ.' }, { status: 400 });
      }
      const rows = parseDocxTablesToTextRows(docXml);
      chapters = parseUploadedPpctToChapters({ grade, rows });
    } else if (typeof body.rawJson === 'string') {
      const parsed = JSON.parse(body.rawJson) as CurriculumChapter[];
      if (Array.isArray(parsed)) chapters = parsed;
    }

    if (chapters.length === 0) {
      return NextResponse.json(
        { error: 'Không đọc được chương/bài hợp lệ từ tệp PPCT tải lên.' },
        { status: 400 }
      );
    }

    if (previewOnly) {
      return NextResponse.json({ ok: true, preview: true, grade, chapters });
    }

    const baseMeta = getDefaultGradeCurriculumMeta(grade);
    const saved = await saveGradePpctOverride({
      grade,
      chapters,
      meta: {
        ...baseMeta,
        ppctVerified: true,
        ppctStatusLabel: 'Đã xác nhận PPCT',
        ppctSource: sourceLabel,
        warningNote: undefined,
      },
    });

    await writeAuditLog({
      action: 'ppct_upload_verified',
      actorRole: 'teacher',
      actorName: teacher.username,
      targetType: 'curriculum',
      targetId: grade,
      summary: `Nạp & xác nhận PPCT Toán ${grade} (${chapters.length} chương) từ ${sourceLabel}`,
    });

    return NextResponse.json({ ok: true, grade, chapters, metaMap: saved.metaMap });
  }

  return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
}
