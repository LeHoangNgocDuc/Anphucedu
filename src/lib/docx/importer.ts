import { metric } from '@vercel/functions';
import crypto from 'node:crypto';
import {
  getDefaultGradeCurriculumMeta,
  normalizeGradeCode,
  resolveCurriculumIds,
} from '../curriculum';
import {
  getCurriculumCatalog,
  getDb,
  getSystemSettings,
  writeAuditLog,
} from '../db';
import {
  sha256Hex,
  storeAssetBuffer,
  writeLocalImportFolderReport,
} from '../storage';
import {
  PERIODIC_TERM_LABELS,
  type ChoiceItem,
  type ContentBlock,
  type ContentCategory,
  type ExamStatus,
  type ImportJobStatus,
  type ParseWarning,
  type PeriodicTerm,
  type SubStatementItem,
} from '../types';
import { blocksToPlainText, parseStandardizedDocx } from './parser';

export interface ImportClassificationOverride {
  title?: string;
  subject?: string;
  grade?: string;
  contentCategory?: ContentCategory;
  periodicTerm?: PeriodicTerm | null;
  chapterName?: string | null;
  lessonName?: string | null;
  durationMinutes?: number;
  openAt?: string | null;
  closeAt?: string | null;
}

export interface AnalyzedDocxClassificationPreview {
  filename: string;
  fileSize: number;
  contentSha256: string;
  duplicateOf?: {
    examId: string;
    examCode: string;
    title: string;
    versionNumber: number;
  } | null;
  existingExamVersionNext?: {
    examId: string;
    examCode: string;
    currentTitle: string;
    nextVersionNumber: number;
  } | null;
  parseError?: string | null;
  examCode: string;
  title: string;
  subject: string;
  grade: string;
  contentCategory: ContentCategory;
  periodicTerm: PeriodicTerm | null;
  chapterName: string | null;
  lessonName: string | null;
  durationMinutes: number;
  totalPoints: number;
  objectivePoints: number;
  sectionCount: number;
  questionCount: number;
  objectiveQuestionCount: number;
  hasEssay: boolean;
  answeredQuestionCount: number;
  rubricQuestionCount: number;
  formulaCount: number;
  figureCount: number;
  tableCount: number;
  warnings: ParseWarning[];
}

export async function analyzeDocxBeforeImport(
  buffer: Buffer,
  filename: string,
  relativePath?: string
): Promise<AnalyzedDocxClassificationPreview> {
  const baseName = filename.split(/[\\/]/).pop() || filename;
  const contentSha256 = sha256Hex(buffer);
  const db = await getDb();
  const catalog = await getCurriculumCatalog();

  const dupRes = await db.execute({
    sql: `SELECT ev.exam_id, ev.version_number, e.exam_code, e.title
          FROM exam_versions ev
          JOIN exams e ON e.id = ev.exam_id
          WHERE ev.content_sha256 = ?
          LIMIT 1`,
    args: [contentSha256],
  });
  const duplicateOf =
    dupRes.rows.length > 0
      ? {
          examId: String(dupRes.rows[0].exam_id),
          examCode: String(dupRes.rows[0].exam_code),
          title: String(dupRes.rows[0].title),
          versionNumber: Number(dupRes.rows[0].version_number),
        }
      : null;

  try {
    const parsed = await parseStandardizedDocx(
      buffer,
      baseName,
      catalog,
      relativePath || filename
    );

    let existingExamVersionNext: AnalyzedDocxClassificationPreview['existingExamVersionNext'] =
      null;
    if (!duplicateOf) {
      const exRes = await db.execute({
        sql: `SELECT e.id, e.exam_code, e.title,
                     (SELECT COALESCE(MAX(version_number), 0) FROM exam_versions WHERE exam_id = e.id) AS max_v
              FROM exams e
              WHERE LOWER(e.exam_code) = LOWER(?)
              LIMIT 1`,
        args: [parsed.examCode],
      });
      if (exRes.rows.length > 0) {
        existingExamVersionNext = {
          examId: String(exRes.rows[0].id),
          examCode: String(exRes.rows[0].exam_code),
          currentTitle: String(exRes.rows[0].title),
          nextVersionNumber: Number(exRes.rows[0].max_v || 0) + 1,
        };
      }
    }

    const objectiveQs = parsed.questions.filter((q) => q.questionType !== 'essay');
    const objectivePoints = Number(
      (objectiveQs.length > 0 ? objectiveQs : parsed.questions)
        .reduce((acc, q) => acc + (Number.isFinite(q.points) ? q.points : 0), 0)
        .toFixed(2)
    );

    return {
      filename: baseName,
      fileSize: buffer.byteLength,
      contentSha256,
      duplicateOf,
      existingExamVersionNext,
      parseError: null,
      examCode: parsed.examCode,
      title: parsed.title,
      subject: parsed.subject,
      grade: parsed.grade,
      contentCategory: parsed.contentCategory,
      periodicTerm: parsed.periodicTerm,
      chapterName: parsed.chapterName,
      lessonName: parsed.lessonName,
      durationMinutes: parsed.durationMinutes,
      totalPoints: parsed.totalPoints,
      objectivePoints,
      sectionCount: parsed.sections.length,
      questionCount: parsed.questions.length,
      objectiveQuestionCount: objectiveQs.length,
      hasEssay: parsed.hasEssay,
      answeredQuestionCount: parsed.answeredQuestionCount,
      rubricQuestionCount: parsed.rubricQuestionCount,
      formulaCount: parsed.formulaCount,
      figureCount: parsed.figureCount,
      tableCount: parsed.tableCount,
      warnings: parsed.warnings,
    };
  } catch (err) {
    return {
      filename: baseName,
      fileSize: buffer.byteLength,
      contentSha256,
      duplicateOf,
      existingExamVersionNext: null,
      parseError:
        err instanceof Error
          ? err.message
          : 'Không đọc được cấu trúc file Word (.docx).',
      examCode: '',
      title: baseName.replace(/\.docx$/i, ''),
      subject: 'Toán',
      grade: '',
      contentCategory: 'unclassified',
      periodicTerm: null,
      chapterName: null,
      lessonName: null,
      durationMinutes: 90,
      totalPoints: 0,
      objectivePoints: 0,
      sectionCount: 0,
      questionCount: 0,
      objectiveQuestionCount: 0,
      hasEssay: false,
      answeredQuestionCount: 0,
      rubricQuestionCount: 0,
      formulaCount: 0,
      figureCount: 0,
      tableCount: 0,
      warnings: [],
    };
  }
}

export interface SingleFileImportInput {
  filename: string;
  relativePath?: string;
  buffer: Buffer;
  targetExamId?: string | null;
  autoPublish?: boolean;
  enableEssay?: boolean;
  activateNewVersion?: boolean;
  classificationOverride?: ImportClassificationOverride | null;
  actorRole: 'teacher' | 'sync_agent';
  actorName: string;
}

export interface SingleFileImportOutcome {
  jobId: string;
  filename: string;
  status: ImportJobStatus;
  examId?: string;
  examCode?: string;
  examTitle?: string;
  examVersionId?: string;
  versionNumber?: number;
  examStatus?: ExamStatus;
  isNewVersion?: boolean;
  grade?: string;
  contentCategory?: ContentCategory;
  periodicTerm?: PeriodicTerm | null;
  chapterName?: string | null;
  lessonName?: string | null;
  warnings: ParseWarning[];
  errorMessage?: string;
}

function remapBlockAssetIds(
  blocks: ContentBlock[],
  assetMap: Map<string, string>
): ContentBlock[] {
  return blocks.map((b) => {
    if (b.type === 'image') {
      return {
        ...b,
        assetId: assetMap.get(b.assetId) || b.assetId,
      };
    }
    if (b.type === 'formula' && b.assetId) {
      return {
        ...b,
        assetId: assetMap.get(b.assetId) || b.assetId,
      };
    }
    if (b.type === 'tikz' && b.fallbackAssetId) {
      return {
        ...b,
        fallbackAssetId: assetMap.get(b.fallbackAssetId) || b.fallbackAssetId,
      };
    }
    if (b.type === 'table') {
      return {
        ...b,
        rows: b.rows.map((r) =>
          r.map((cell) => ({
            ...cell,
            blocks: remapBlockAssetIds(cell.blocks, assetMap),
          }))
        ),
      };
    }
    return b;
  });
}

async function updateJobProgress(
  jobId: string,
  progressPercent: number,
  stepMessage: string,
  status: ImportJobStatus = 'processing'
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `UPDATE import_jobs
          SET status = ?, progress_percent = ?, step_message = ?, updated_at = ?
          WHERE id = ?`,
    args: [status, progressPercent, stepMessage, new Date().toISOString(), jobId],
  });
}

export async function createImportBatch(params: {
  sourceMode: 'admin_files' | 'admin_folder' | 'folder_sync_agent' | 'local_inbox_scan';
  totalFiles: number;
  autoPublish: boolean;
  createdBy: string;
}): Promise<string> {
  const db = await getDb();
  const batchId = crypto.randomUUID();
  await db.execute({
    sql: `INSERT INTO import_batches
          (id, source_mode, total_files, succeeded_count, duplicate_count, needs_review_count, failed_count, auto_publish, created_by, created_at)
          VALUES (?, ?, ?, 0, 0, 0, 0, ?, ?, ?)`,
    args: [
      batchId,
      params.sourceMode,
      params.totalFiles,
      params.autoPublish ? 1 : 0,
      params.createdBy,
      new Date().toISOString(),
    ],
  });
  return batchId;
}

export async function finalizeImportBatch(batchId: string): Promise<void> {
  const db = await getDb();
  const counts = await db.execute({
    sql: `SELECT status, COUNT(*) as cnt FROM import_jobs WHERE batch_id = ? GROUP BY status`,
    args: [batchId],
  });
  let succeeded = 0;
  let duplicate = 0;
  let needsReview = 0;
  let failed = 0;
  for (const r of counts.rows) {
    const st = String(r.status);
    const c = Number(r.cnt || 0);
    if (st === 'success') succeeded += c;
    else if (st === 'duplicate') duplicate += c;
    else if (st === 'needs_review') needsReview += c;
    else if (st === 'failed') failed += c;
  }
  await db.execute({
    sql: `UPDATE import_batches
          SET succeeded_count = ?, duplicate_count = ?, needs_review_count = ?, failed_count = ?, completed_at = ?
          WHERE id = ?`,
    args: [succeeded, duplicate, needsReview, failed, new Date().toISOString(), batchId],
  });
}

export async function importSingleDocxInBatch(
  batchId: string,
  input: SingleFileImportInput,
  precreatedJobId?: string
): Promise<SingleFileImportOutcome> {
  const startedAt = performance.now();
  const db = await getDb();
  const settings = await getSystemSettings();
  const nowIso = new Date().toISOString();
  const jobId = precreatedJobId || crypto.randomUUID();

  // Ignore Word temporary lock files ~$*.docx gracefully
  const baseName = input.filename.split(/[\\/]/).pop() || input.filename;
  if (baseName.startsWith('~$')) {
    if (!precreatedJobId) {
      await db.execute({
        sql: `INSERT INTO import_jobs (id, batch_id, filename, relative_path, file_size, status, progress_percent, step_message, error_message, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 'failed', 100, 'Bỏ qua tệp tạm của Word', ?, ?, ?)`,
        args: [
          jobId,
          batchId,
          baseName,
          input.relativePath || baseName,
          input.buffer.byteLength,
          'Đây là tệp khóa tạm (~$) sinh ra khi Word đang mở file, không phải tệp đề chính.',
          nowIso,
          nowIso,
        ],
      });
    }
    return {
      jobId,
      filename: baseName,
      status: 'failed',
      warnings: [],
      errorMessage:
        'Đây là tệp khóa tạm (~$) sinh ra khi Microsoft Word đang mở file. Vui lòng lưu và đóng tệp trong Word.',
    };
  }

  const contentSha = sha256Hex(input.buffer);

  if (!precreatedJobId) {
    await db.execute({
      sql: `INSERT INTO import_jobs
            (id, batch_id, filename, relative_path, file_size, content_sha256, status, progress_percent, step_message, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'processing', 10, 'Đang kiểm tra mã băm chống trùng...', ?, ?)`,
      args: [
        jobId,
        batchId,
        baseName,
        input.relativePath || baseName,
        input.buffer.byteLength,
        contentSha,
        nowIso,
        nowIso,
      ],
    });
  } else {
    await db.execute({
      sql: `UPDATE import_jobs SET content_sha256 = ?, file_size = ? WHERE id = ?`,
      args: [contentSha, input.buffer.byteLength, jobId],
    });
    await updateJobProgress(jobId, 10, 'Đang kiểm tra mã băm chống trùng...');
  }

  try {
    // 1. Check duplicate SHA-256 across exam_versions
    const dupRes = await db.execute({
      sql: `SELECT ev.id AS version_id, ev.exam_id, ev.version_number, e.exam_code, e.title, e.status
            FROM exam_versions ev
            JOIN exams e ON e.id = ev.exam_id
            WHERE ev.content_sha256 = ?
            LIMIT 1`,
      args: [contentSha],
    });

    if (dupRes.rows.length > 0) {
      const existing = dupRes.rows[0];
      const msg = `Tệp trùng 100% nội dung với đề "${existing.title}" (Mã đề: ${existing.exam_code}, Phiên bản v${existing.version_number}). Hệ thống không tạo bản trùng.`;
      await db.execute({
        sql: `UPDATE import_jobs
              SET status = 'duplicate', progress_percent = 100, step_message = ?, exam_id = ?, exam_version_id = ?, version_number = ?, updated_at = ?
              WHERE id = ?`,
        args: [
          msg,
          String(existing.exam_id),
          String(existing.version_id),
          Number(existing.version_number),
          new Date().toISOString(),
          jobId,
        ],
      });
      metric('exams.imported', 1, { outcome: 'duplicate' });
      metric('exams.import_duration_ms', performance.now() - startedAt);
      return {
        jobId,
        filename: baseName,
        status: 'duplicate',
        examId: String(existing.exam_id),
        examCode: String(existing.exam_code),
        examTitle: String(existing.title),
        examVersionId: String(existing.version_id),
        versionNumber: Number(existing.version_number),
        examStatus: String(existing.status) as ExamStatus,
        warnings: [],
      };
    }

    // 2. Structural DOCX parsing with unified curriculum catalog
    await updateJobProgress(jobId, 35, 'Đang đọc cấu trúc đề Word, công thức Toán và hình vẽ...');
    const catalog = await getCurriculumCatalog();
    const parsed = await parseStandardizedDocx(
      input.buffer,
      baseName,
      catalog,
      input.relativePath || input.filename
    );

    const ov = input.classificationOverride;
    const finalSubject = (ov?.subject ?? parsed.subject) || 'Toán';
    const finalGrade = ov?.grade !== undefined ? ov.grade.trim() : parsed.grade;
    const finalCategory: ContentCategory =
      ov?.contentCategory !== undefined ? ov.contentCategory : parsed.contentCategory;
    const finalPeriodicTerm: PeriodicTerm | null =
      finalCategory === 'periodic'
        ? (ov?.periodicTerm !== undefined ? ov.periodicTerm : parsed.periodicTerm) || null
        : null;
    const finalChapterName: string | null =
      finalCategory === 'regular'
        ? (ov?.chapterName !== undefined ? ov.chapterName : parsed.chapterName) || null
        : null;
    const finalLessonName: string | null =
      finalCategory === 'regular'
        ? (ov?.lessonName !== undefined ? ov.lessonName : parsed.lessonName) || null
        : null;
    const normGrade = normalizeGradeCode(finalGrade || '');
    const resolvedIds =
      normGrade && finalCategory === 'regular'
        ? resolveCurriculumIds({
            catalog,
            grade: normGrade,
            chapterName: finalChapterName,
            lessonName: finalLessonName,
          })
        : null;
    const finalCurriculumId: string | null = normGrade
      ? resolvedIds?.curriculumId || getDefaultGradeCurriculumMeta(normGrade).curriculumId
      : null;
    const finalChapterId: string | null =
      finalCategory === 'regular' ? resolvedIds?.chapterId || null : null;
    const finalLessonId: string | null =
      finalCategory === 'regular' ? resolvedIds?.lessonId || null : null;
    const storedChapterName: string | null =
      finalCategory === 'regular' ? resolvedIds?.chapterName || finalChapterName : null;
    const storedLessonName: string | null =
      finalCategory === 'regular' ? resolvedIds?.lessonName || finalLessonName : null;
    const finalDuration =
      ov?.durationMinutes && ov.durationMinutes >= 5
        ? Math.round(ov.durationMinutes)
        : parsed.durationMinutes;
    const finalOpenAt = ov?.openAt || null;
    const finalCloseAt = ov?.closeAt || null;

    let finalSemester = parsed.semester;
    let finalTopic = parsed.topic;
    if (finalCategory === 'periodic' && finalPeriodicTerm) {
      finalSemester = PERIODIC_TERM_LABELS[finalPeriodicTerm];
      finalTopic = PERIODIC_TERM_LABELS[finalPeriodicTerm];
    } else if (finalCategory === 'regular') {
      finalSemester = 'Ôn tập thường xuyên';
      finalTopic = finalLessonName || finalChapterName || 'Ôn tập thường xuyên';
    } else {
      finalSemester = 'Chưa phân loại';
      finalTopic = 'Chưa phân loại';
    }

    const enableEssay =
      input.enableEssay !== undefined ? input.enableEssay : settings.defaultEnableEssay;

    // Filter active warnings relevant to published mode:
    // Notice Section 11: ANY warning on active questions or unassigned assets forces status = 'needs_review'!
    // Even if enableEssay is false, we keep all warnings recorded transparently for the teacher;
    // and if any warning occurs on objective questions (or unassigned image, or essay when enableEssay is true, or missing figure anywhere), we flag needs_review!
    const hasReviewWarnings = parsed.warnings.length > 0;

    // 3. Upload source DOCX (teacher_only!) & extracted figures/formula images
    await updateJobProgress(jobId, 60, 'Đang lưu trữ file Word gốc và tài nguyên hình/công thức...');
    const examVersionId = crypto.randomUUID();

    const sourceAssetId = crypto.randomUUID();
    const storedDocx = await storeAssetBuffer({
      assetId: sourceAssetId,
      category: 'docx',
      originalName: baseName,
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: input.buffer,
      accessLevel: 'teacher_only',
    });

    const tempToRealAssetId = new Map<string, string>();
    const preparedAssets: Array<{
      id: string;
      assetType: string;
      originalName: string;
      mimeType: string;
      byteSize: number;
      sha256: string;
      width: number | null;
      height: number | null;
      storageProvider: string;
      storagePath: string;
      publicUrl: string | null;
      accessLevel: 'teacher_only' | 'public_exam';
      linkedQuestionTempId?: string;
      linkedGroupTempId?: string;
    }> = [];

    for (const rawAsset of parsed.assets) {
      const realId = crypto.randomUUID();
      tempToRealAssetId.set(rawAsset.tempId, realId);
      // Keep figures, formula images, and rubric solution images accessible via /api/assets/[id]
      // so student mobile devices can load post-submission solutions cleanly (only source_docx is teacher_only).
      const accessLevel = 'public_exam';
      const category =
        rawAsset.assetType === 'formula_image' ? 'formulas' : 'figures';
      const stored = await storeAssetBuffer({
        assetId: realId,
        category,
        originalName: rawAsset.originalName,
        mimeType: rawAsset.mimeType,
        buffer: rawAsset.buffer,
        accessLevel,
      });
      preparedAssets.push({
        id: realId,
        assetType: rawAsset.assetType,
        originalName: rawAsset.originalName,
        mimeType: rawAsset.mimeType,
        byteSize: stored.byteSize,
        sha256: stored.sha256,
        width: stored.width ?? rawAsset.width ?? null,
        height: stored.height ?? rawAsset.height ?? null,
        storageProvider: stored.storageProvider,
        storagePath: stored.storagePath,
        publicUrl: stored.publicUrl,
        accessLevel,
        linkedQuestionTempId: rawAsset.linkedQuestionTempId,
        linkedGroupTempId: rawAsset.linkedGroupTempId,
      });
    }

    // Remap warning assetIds to real UUIDs
    const finalWarnings: ParseWarning[] = parsed.warnings.map((w) => ({
      ...w,
      ...(w.assetId ? { assetId: tempToRealAssetId.get(w.assetId) || w.assetId } : {}),
    }));

    // 4. Determine new Exam vs New Version of Existing Exam (Section 7)
    await updateJobProgress(jobId, 80, 'Đang ghi dữ liệu câu hỏi, thành phần và đáp án vào ngân hàng...');
    let existingExamRow: Record<string, unknown> | null = null;
    if (input.targetExamId) {
      const r = await db.execute({
        sql: `SELECT * FROM exams WHERE id = ? LIMIT 1`,
        args: [input.targetExamId],
      });
      if (r.rows.length > 0) existingExamRow = r.rows[0] as Record<string, unknown>;
    }
    if (!existingExamRow) {
      const r = await db.execute({
        sql: `SELECT * FROM exams WHERE LOWER(exam_code) = LOWER(?) LIMIT 1`,
        args: [parsed.examCode],
      });
      if (r.rows.length > 0) existingExamRow = r.rows[0] as Record<string, unknown>;
    }

    const shouldAutoPublish =
      input.autoPublish !== undefined
        ? input.autoPublish
        : settings.autoPublishOnCleanImport;

    let examId: string;
    let examCode: string;
    let examTitle: string;
    let versionNumber = 1;
    let isNewVersion = false;
    let resultingExamStatus: ExamStatus;

    // Count active points & questions according to enableEssay
    const activeQuestions = enableEssay
      ? parsed.questions
      : parsed.questions.filter((q) => q.questionType !== 'essay');
    const totalPoints = Number(
      (activeQuestions.length > 0 ? activeQuestions : parsed.questions)
        .reduce((acc, q) => acc + q.points, 0)
        .toFixed(2)
    );

    if (existingExamRow) {
      isNewVersion = true;
      examId = String(existingExamRow.id);
      examCode = String(existingExamRow.exam_code);
      examTitle = ov?.title?.trim() || String(existingExamRow.title);
      const maxVRes = await db.execute({
        sql: `SELECT COALESCE(MAX(version_number), 0) AS max_v FROM exam_versions WHERE exam_id = ?`,
        args: [examId],
      });
      versionNumber = Number(maxVRes.rows[0]?.max_v || 0) + 1;

      const prevStatus = String(existingExamRow.status) as ExamStatus;
      if (hasReviewWarnings) {
        // Keep previous published version safe if teacher didn't force activation, or mark needs_review when activating!
        resultingExamStatus =
          input.activateNewVersion === false && prevStatus === 'published'
            ? 'published'
            : 'needs_review';
      } else if (shouldAutoPublish) {
        resultingExamStatus = 'published';
      } else {
        resultingExamStatus =
          prevStatus === 'archived' || prevStatus === 'trashed' ? 'draft' : prevStatus;
      }
    } else {
      examId = crypto.randomUUID();
      examCode = parsed.examCode;
      examTitle = ov?.title?.trim() || parsed.title;
      versionNumber = 1;
      if (hasReviewWarnings) {
        resultingExamStatus = 'needs_review';
      } else if (shouldAutoPublish) {
        resultingExamStatus = 'published';
      } else {
        resultingExamStatus = 'draft';
      }
    }

    const txTime = new Date().toISOString();

    if (!existingExamRow) {
      await db.execute({
        sql: `INSERT INTO exams
              (id, exam_code, title, subject, grade, content_category, periodic_term, chapter_name, lesson_name, curriculum_id, chapter_id, lesson_id, semester, topic, duration_minutes, status, current_version_id, active_version_number, open_at, close_at, allow_retake, enable_essay, score_release_mode, scores_released, short_answer_config_json, school_header, teacher_note, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          examId,
          examCode,
          examTitle,
          finalSubject,
          normGrade || finalGrade,
          finalCategory,
          finalPeriodicTerm,
          storedChapterName,
          storedLessonName,
          finalCurriculumId,
          finalChapterId,
          finalLessonId,
          finalSemester,
          finalTopic,
          finalDuration,
          resultingExamStatus,
          examVersionId,
          versionNumber,
          finalOpenAt,
          finalCloseAt,
          settings.defaultAllowRetake ? 1 : 0,
          enableEssay ? 1 : 0,
          settings.defaultScoreReleaseMode,
          settings.defaultScoreReleaseMode === 'immediate' ? 1 : 0,
          JSON.stringify(settings.shortAnswerRules),
          parsed.schoolHeader || null,
          parsed.teacherNote || null,
          txTime,
          txTime,
        ],
      });
    }

    // Insert exam_versions row
    await db.execute({
      sql: `INSERT INTO exam_versions
            (id, exam_id, version_number, content_sha256, source_filename, source_asset_id, total_questions, total_points, has_essay, parse_warnings_json, is_visible_to_students, change_note, created_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      args: [
        examVersionId,
        examId,
        versionNumber,
        contentSha,
        baseName,
        sourceAssetId,
        parsed.questions.length,
        totalPoints,
        parsed.hasEssay ? 1 : 0,
        JSON.stringify(finalWarnings),
        isNewVersion
          ? `Cập nhật phiên bản v${versionNumber} từ tệp ${baseName}`
          : `Nhập lần đầu từ tệp ${baseName}`,
        input.actorName,
        txTime,
      ],
    });

    // Insert source DOCX asset record
    await db.execute({
      sql: `INSERT INTO exam_assets
            (id, exam_version_id, asset_type, original_name, mime_type, byte_size, sha256, storage_provider, storage_path, public_url, access_level, created_at)
            VALUES (?, ?, 'source_docx', ?, ?, ?, ?, ?, ?, ?, 'teacher_only', ?)`,
      args: [
        sourceAssetId,
        examVersionId,
        baseName,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        storedDocx.byteSize,
        storedDocx.sha256,
        storedDocx.storageProvider,
        storedDocx.storagePath,
        storedDocx.publicUrl,
        txTime,
      ],
    });

    // Map section & group & question temp IDs to real UUIDs
    const secIdMap = new Map<string, string>();
    for (const sec of parsed.sections) {
      const realSecId = crypto.randomUUID();
      secIdMap.set(sec.tempId, realSecId);
      const remappedShared = remapBlockAssetIds(sec.sharedStemBlocks, tempToRealAssetId);
      await db.execute({
        sql: `INSERT INTO exam_sections
              (id, exam_version_id, part_label, title, instructions, shared_stem_blocks_json, scoring_rule, points_per_question, total_points, order_index)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          realSecId,
          examVersionId,
          sec.partLabel,
          sec.title,
          sec.instructions || null,
          JSON.stringify(remappedShared),
          sec.scoringRule,
          sec.pointsPerQuestion,
          sec.totalPoints,
          sec.orderIndex,
        ],
      });
    }

    const grpIdMap = new Map<string, string>();
    for (const grp of parsed.groups) {
      const realGrpId = crypto.randomUUID();
      grpIdMap.set(grp.tempId, realGrpId);
      const remappedPrompt = remapBlockAssetIds(grp.promptBlocks, tempToRealAssetId);
      await db.execute({
        sql: `INSERT INTO exam_question_groups
              (id, exam_version_id, section_id, title, prompt_blocks_json, order_index)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          realGrpId,
          examVersionId,
          secIdMap.get(grp.sectionTempId)!,
          grp.title,
          JSON.stringify(remappedPrompt),
          grp.orderIndex,
        ],
      });
    }

    const qIdMap = new Map<string, string>();
    for (const q of parsed.questions) {
      const realQId = crypto.randomUUID();
      qIdMap.set(q.tempId, realQId);

      const remappedStem = remapBlockAssetIds(q.stemBlocks, tempToRealAssetId);
      const remappedChoices: ChoiceItem[] = q.choices.map((c) => ({
        label: c.label,
        blocks: remapBlockAssetIds(c.blocks, tempToRealAssetId),
      }));
      const remappedStatements: SubStatementItem[] = q.statements.map((s) => ({
        label: s.label,
        blocks: remapBlockAssetIds(s.blocks, tempToRealAssetId),
      }));
      const remappedRubric = remapBlockAssetIds(
        q.answerKey.rubricBlocks,
        tempToRealAssetId
      );

      await db.execute({
        sql: `INSERT INTO exam_questions
              (id, exam_version_id, section_id, group_id, question_number, section_question_number, question_label, question_type, points, order_index, is_required, stem_blocks_json, choices_json, statements_json, answer_hint, needs_review, review_note)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          realQId,
          examVersionId,
          secIdMap.get(q.sectionTempId)!,
          q.groupTempId ? grpIdMap.get(q.groupTempId) || null : null,
          q.questionNumber,
          q.sectionQuestionNumber,
          q.questionLabel,
          q.questionType,
          q.points,
          q.orderIndex,
          q.isRequired ? 1 : 0,
          JSON.stringify(remappedStem),
          JSON.stringify(remappedChoices),
          JSON.stringify(remappedStatements),
          q.answerHint || null,
          q.needsReview ? 1 : 0,
          q.reviewNote || null,
        ],
      });

      // Persist granular searchable question_components (Section 6) via single batch write
      let compOrder = 0;
      const compBatch: Array<{ sql: string; args: (string | number | null)[] }> = [];
      const collectBlockComponents = (
        blocks: ContentBlock[],
        rolePrefix?: { kind: 'choice' | 'sub_item'; label: string }
      ) => {
        if (rolePrefix) {
          compBatch.push({
            sql: `INSERT INTO question_components
                  (id, question_id, exam_version_id, component_type, label, content_text, order_index)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [
              crypto.randomUUID(),
              realQId,
              examVersionId,
              rolePrefix.kind,
              rolePrefix.label,
              blocksToPlainText(blocks),
              compOrder++,
            ],
          });
        }
        for (const blk of blocks) {
          if (blk.type === 'text' && blk.text.trim()) {
            compBatch.push({
              sql: `INSERT INTO question_components
                    (id, question_id, exam_version_id, component_type, label, content_text, order_index)
                    VALUES (?, ?, ?, 'text', ?, ?, ?)`,
              args: [
                crypto.randomUUID(),
                realQId,
                examVersionId,
                rolePrefix?.label || null,
                blk.text,
                compOrder++,
              ],
            });
          } else if (blk.type === 'formula') {
            compBatch.push({
              sql: `INSERT INTO question_components
                    (id, question_id, exam_version_id, component_type, label, latex, asset_id, order_index)
                    VALUES (?, ?, ?, 'formula', ?, ?, ?, ?)`,
              args: [
                crypto.randomUUID(),
                realQId,
                examVersionId,
                rolePrefix?.label || null,
                blk.latex || null,
                blk.assetId || null,
                compOrder++,
              ],
            });
          } else if (blk.type === 'image') {
            compBatch.push({
              sql: `INSERT INTO question_components
                    (id, question_id, exam_version_id, component_type, label, asset_id, content_text, order_index)
                    VALUES (?, ?, ?, 'image', ?, ?, ?, ?)`,
              args: [
                crypto.randomUUID(),
                realQId,
                examVersionId,
                rolePrefix?.label || null,
                blk.assetId,
                blk.alt || null,
                compOrder++,
              ],
            });
          } else if (blk.type === 'tikz') {
            compBatch.push({
              sql: `INSERT INTO question_components
                    (id, question_id, exam_version_id, component_type, label, latex, asset_id, content_text, order_index)
                    VALUES (?, ?, ?, 'tikz', ?, ?, ?, ?, ?)`,
              args: [
                crypto.randomUUID(),
                realQId,
                examVersionId,
                rolePrefix?.label || null,
                blk.code,
                blk.fallbackAssetId || null,
                blk.caption || null,
                compOrder++,
              ],
            });
          } else if (blk.type === 'table') {
            compBatch.push({
              sql: `INSERT INTO question_components
                    (id, question_id, exam_version_id, component_type, label, content_text, table_json, order_index)
                    VALUES (?, ?, ?, 'table', ?, ?, ?, ?)`,
              args: [
                crypto.randomUUID(),
                realQId,
                examVersionId,
                rolePrefix?.label || null,
                blocksToPlainText([blk]),
                JSON.stringify(blk.rows),
                compOrder++,
              ],
            });
          }
        }
      };

      collectBlockComponents(remappedStem);
      for (const ch of remappedChoices) {
        collectBlockComponents(ch.blocks, { kind: 'choice', label: ch.label });
      }
      for (const st of remappedStatements) {
        collectBlockComponents(st.blocks, { kind: 'sub_item', label: st.label });
      }
      if (compBatch.length > 0) {
        await db.batch(compBatch, 'write');
      }

      // Persist isolated question_answer_keys (Section 6 & 10)
      await db.execute({
        sql: `INSERT INTO question_answer_keys
              (id, question_id, exam_version_id, correct_choice, true_false_keys_json, accepted_short_answers_json, normalization_rule_json, rubric_blocks_json, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          crypto.randomUUID(),
          realQId,
          examVersionId,
          q.answerKey.correctChoice || null,
          q.answerKey.trueFalseKeys ? JSON.stringify(q.answerKey.trueFalseKeys) : null,
          q.answerKey.acceptedShortAnswers
            ? JSON.stringify(q.answerKey.acceptedShortAnswers)
            : null,
          JSON.stringify(settings.shortAnswerRules),
          JSON.stringify(remappedRubric),
          txTime,
        ],
      });
    }

    // Insert extracted figure/formula assets with real linked_question_id / linked_group_id and dimensions
    for (const pa of preparedAssets) {
      await db.execute({
        sql: `INSERT INTO exam_assets
              (id, exam_version_id, asset_type, original_name, mime_type, byte_size, sha256, width, height, storage_provider, storage_path, public_url, access_level, linked_question_id, linked_group_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          pa.id,
          examVersionId,
          pa.assetType,
          pa.originalName,
          pa.mimeType,
          pa.byteSize,
          pa.sha256,
          pa.width,
          pa.height,
          pa.storageProvider,
          pa.storagePath,
          pa.publicUrl,
          pa.accessLevel,
          pa.linkedQuestionTempId ? qIdMap.get(pa.linkedQuestionTempId) || null : null,
          pa.linkedGroupTempId ? grpIdMap.get(pa.linkedGroupTempId) || null : null,
          txTime,
        ],
      });
    }

    // If updating existing exam and activation requested
    if (existingExamRow) {
      const activate = input.activateNewVersion !== false;
      const shouldUpdateClassification =
        Boolean(ov) || String(existingExamRow.content_category || 'unclassified') === 'unclassified';

      if (activate) {
        if (shouldUpdateClassification) {
          await db.execute({
            sql: `UPDATE exams
                  SET title = ?, grade = ?, content_category = ?, periodic_term = ?, chapter_name = ?, lesson_name = ?, semester = ?, topic = ?, duration_minutes = ?,
                      current_version_id = ?, active_version_number = ?, status = ?, deleted_at = NULL, updated_at = ?
                  WHERE id = ?`,
            args: [
              examTitle,
              finalGrade,
              finalCategory,
              finalPeriodicTerm,
              finalChapterName,
              finalLessonName,
              finalSemester,
              finalTopic,
              finalDuration,
              examVersionId,
              versionNumber,
              resultingExamStatus,
              txTime,
              examId,
            ],
          });
        } else {
          await db.execute({
            sql: `UPDATE exams
                  SET current_version_id = ?, active_version_number = ?, status = ?, deleted_at = NULL, updated_at = ?
                  WHERE id = ?`,
            args: [examVersionId, versionNumber, resultingExamStatus, txTime, examId],
          });
        }
      } else {
        await db.execute({
          sql: `UPDATE exams SET updated_at = ? WHERE id = ?`,
          args: [txTime, examId],
        });
      }
    }

    const jobStatus: ImportJobStatus = hasReviewWarnings ? 'needs_review' : 'success';
    const doneMsg = hasReviewWarnings
      ? `Đã nhập ${parsed.questions.length} câu (Phiên bản v${versionNumber}) — Có ${finalWarnings.length} mục cần giáo viên kiểm tra trước khi công khai.`
      : isNewVersion
      ? `Đã tạo phiên bản mới v${versionNumber} thành công (${parsed.questions.length} câu).`
      : `Đã nhập thành công ${parsed.questions.length} câu (${
          resultingExamStatus === 'published' ? 'Đã công khai' : 'Bản nháp'
        }).`;

    await db.execute({
      sql: `UPDATE import_jobs
            SET status = ?, progress_percent = 100, step_message = ?, exam_id = ?, exam_version_id = ?, version_number = ?, warnings_json = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        jobStatus,
        doneMsg,
        examId,
        examVersionId,
        versionNumber,
        JSON.stringify(finalWarnings),
        new Date().toISOString(),
        jobId,
      ],
    });

    await writeAuditLog({
      action: isNewVersion ? 'create_version' : 'import_exam',
      actorRole: input.actorRole,
      actorName: input.actorName,
      targetType: 'exam',
      targetId: examId,
      summary: `${isNewVersion ? `Tạo phiên bản v${versionNumber}` : 'Nhập đề mới'} "${examTitle}" từ file ${baseName}`,
      details: {
        filename: baseName,
        examCode,
        versionNumber,
        totalQuestions: parsed.questions.length,
        warningCount: finalWarnings.length,
        status: resultingExamStatus,
      },
    });

    await writeLocalImportFolderReport({
      kind: hasReviewWarnings ? 'LOI_CAN_XU_LY' : 'DA_NHAP',
      filename: baseName,
      copyBuffer: hasReviewWarnings ? undefined : input.buffer,
      reportData: {
        filename: baseName,
        importedAt: txTime,
        status: jobStatus,
        examId,
        examCode,
        examTitle,
        versionNumber,
        totalQuestions: parsed.questions.length,
        warnings: finalWarnings,
      },
    });

    metric('exams.imported', 1, {
      outcome: hasReviewWarnings ? 'needs_review' : 'success',
    });
    metric('exams.import_duration_ms', performance.now() - startedAt);

    return {
      jobId,
      filename: baseName,
      status: jobStatus,
      examId,
      examCode,
      examTitle,
      examVersionId,
      versionNumber,
      examStatus: resultingExamStatus,
      isNewVersion,
      grade: finalGrade,
      contentCategory: finalCategory,
      periodicTerm: finalPeriodicTerm,
      chapterName: finalChapterName,
      lessonName: finalLessonName,
      warnings: finalWarnings,
    };
  } catch (err) {
    const errMsg =
      err instanceof Error
        ? err.message
        : 'Không thể đọc cấu trúc file Word (.docx). Vui lòng kiểm tra định dạng tệp.';

    await db.execute({
      sql: `UPDATE import_jobs
            SET status = 'failed', progress_percent = 100, step_message = 'Nhập thất bại', error_message = ?, updated_at = ?
            WHERE id = ?`,
      args: [errMsg, new Date().toISOString(), jobId],
    });

    await writeLocalImportFolderReport({
      kind: 'LOI_CAN_XU_LY',
      filename: baseName,
      reportData: {
        filename: baseName,
        importedAt: new Date().toISOString(),
        status: 'failed',
        errorMessage: errMsg,
      },
    });

    metric('exams.imported', 1, { outcome: 'error' });
    metric('exams.import_duration_ms', performance.now() - startedAt);

    return {
      jobId,
      filename: baseName,
      status: 'failed',
      warnings: [],
      errorMessage: errMsg,
    };
  }
}
