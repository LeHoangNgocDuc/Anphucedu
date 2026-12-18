import { createClient, type Client } from '@libsql/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CURRICULUM_CATALOG,
  DEFAULT_GRADE_CURRICULUM_META,
  detectExamClassification,
  getDefaultGradeCurriculumMeta,
  normalizeGradeCode,
  resolveCurriculumIds,
} from './curriculum';
import {
  DEFAULT_SHORT_ANSWER_CONFIG,
  PERIODIC_TERM_LABELS,
  type CurriculumMap,
  type GradeCurriculumMeta,
  type PeriodicTerm,
  type SystemSettings,
} from './types';

let _client: Client | null = null;
let _schemaPromise: Promise<void> | null = null;

function findEnvByPattern(
  exactKeys: string[],
  suffixPattern: RegExp,
  valuePrefix?: string
): string {
  for (const k of exactKeys) {
    const v = process.env[k]?.trim();
    if (v) return v;
  }
  for (const [k, rawV] of Object.entries(process.env)) {
    const v = rawV?.trim();
    if (!v) continue;
    if (suffixPattern.test(k)) return v;
    if (valuePrefix && v.startsWith(valuePrefix)) return v;
  }
  return '';
}

export function isServerlessReadOnlyFs(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.cwd().startsWith('/var/task')
  );
}

function resolveDbUrl(): string {
  const envUrl = findEnvByPattern(
    ['TURSO_DATABASE_URL', 'LIBSQL_URL', 'DATABASE_URL'],
    /(?:TURSO_DATABASE_URL|LIBSQL_URL)$/i,
    'libsql://'
  );
  if (envUrl) {
    if (envUrl.startsWith('file:')) {
      if (isServerlessReadOnlyFs()) {
        throw new Error(
          'Chưa kết nối cơ sở dữ liệu đám mây Turso trên Vercel (TURSO_DATABASE_URL đang trỏ tới file cục bộ). Vui lòng vào thẻ Storage trên Vercel -> kết nối Turso rồi Redeploy.'
        );
      }
      const rel = envUrl.slice('file:'.length);
      const abs = path.isAbsolute(rel) ? rel : path.resolve(process.cwd(), rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      return `file:${abs.replace(/\\/g, '/')}`;
    }
    return envUrl;
  }

  if (isServerlessReadOnlyFs()) {
    throw new Error(
      'Website trên Vercel chưa được kết nối cơ sở dữ liệu Turso. Thầy hãy vào Project trên Vercel -> thẻ Storage -> Browse Marketplace -> chọn Turso (gói Free) -> Connect to Project rồi bấm Redeploy.'
    );
  }

  const defaultDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(defaultDir, { recursive: true });
  const defaultFile = path.join(defaultDir, 'ngan_hang_de.db').replace(/\\/g, '/');
  return `file:${defaultFile}`;
}

export function getRawClient(): Client {
  if (!_client) {
    const url = resolveDbUrl();
    const authToken =
      findEnvByPattern(
        ['TURSO_AUTH_TOKEN', 'LIBSQL_AUTH_TOKEN'],
        /(?:TURSO_AUTH_TOKEN|LIBSQL_AUTH_TOKEN)$/i
      ) || undefined;
    _client = createClient({
      url,
      authToken,
    });
  }
  return _client;
}

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    exam_code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT 'Toán',
    grade TEXT NOT NULL DEFAULT '6',
    semester TEXT NOT NULL DEFAULT 'Học kỳ 1',
    topic TEXT NOT NULL DEFAULT 'Chưa phân loại',
    content_category TEXT NOT NULL DEFAULT 'unclassified',
    periodic_term TEXT,
    chapter_name TEXT,
    lesson_name TEXT,
    curriculum_id TEXT,
    chapter_id TEXT,
    lesson_id TEXT,
    scope_note TEXT,
    exam_instructions TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 60,
    status TEXT NOT NULL DEFAULT 'draft',
    previous_status TEXT,
    deleted_at TEXT,
    current_version_id TEXT,
    active_version_number INTEGER NOT NULL DEFAULT 1,
    allow_retake INTEGER NOT NULL DEFAULT 1,
    enable_essay INTEGER NOT NULL DEFAULT 0,
    score_release_mode TEXT NOT NULL DEFAULT 'immediate',
    scores_released INTEGER NOT NULL DEFAULT 1,
    open_at TEXT,
    close_at TEXT,
    short_answer_config_json TEXT NOT NULL,
    school_header TEXT,
    teacher_note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS exam_versions (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    content_sha256 TEXT NOT NULL,
    source_filename TEXT NOT NULL,
    source_asset_id TEXT,
    total_questions INTEGER NOT NULL DEFAULT 0,
    total_points REAL NOT NULL DEFAULT 10,
    has_essay INTEGER NOT NULL DEFAULT 0,
    parse_warnings_json TEXT NOT NULL DEFAULT '[]',
    is_visible_to_students INTEGER NOT NULL DEFAULT 1,
    change_note TEXT,
    created_by TEXT NOT NULL DEFAULT 'giaovien',
    created_at TEXT NOT NULL,
    FOREIGN KEY (exam_id) REFERENCES exams(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exam_versions_exam ON exam_versions(exam_id, version_number DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_exam_versions_sha ON exam_versions(content_sha256)`,
  `CREATE TABLE IF NOT EXISTS exam_assets (
    id TEXT PRIMARY KEY,
    exam_version_id TEXT,
    asset_type TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    width INTEGER,
    height INTEGER,
    storage_provider TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    public_url TEXT,
    access_level TEXT NOT NULL DEFAULT 'public_exam',
    linked_question_id TEXT,
    linked_group_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exam_assets_version ON exam_assets(exam_version_id)`,
  `CREATE TABLE IF NOT EXISTS exam_asset_blobs (
    asset_id TEXT PRIMARY KEY,
    data_base64 TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS exam_sections (
    id TEXT PRIMARY KEY,
    exam_version_id TEXT NOT NULL,
    part_label TEXT NOT NULL,
    title TEXT NOT NULL,
    instructions TEXT,
    shared_stem_blocks_json TEXT NOT NULL DEFAULT '[]',
    scoring_rule TEXT NOT NULL DEFAULT 'standard_mcq',
    points_per_question REAL NOT NULL DEFAULT 0.25,
    total_points REAL NOT NULL DEFAULT 0,
    order_index INTEGER NOT NULL,
    FOREIGN KEY (exam_version_id) REFERENCES exam_versions(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exam_sections_version ON exam_sections(exam_version_id, order_index)`,
  `CREATE TABLE IF NOT EXISTS exam_question_groups (
    id TEXT PRIMARY KEY,
    exam_version_id TEXT NOT NULL,
    section_id TEXT NOT NULL,
    title TEXT,
    prompt_blocks_json TEXT NOT NULL DEFAULT '[]',
    order_index INTEGER NOT NULL,
    FOREIGN KEY (exam_version_id) REFERENCES exam_versions(id),
    FOREIGN KEY (section_id) REFERENCES exam_sections(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_question_groups_version ON exam_question_groups(exam_version_id, order_index)`,
  `CREATE TABLE IF NOT EXISTS exam_questions (
    id TEXT PRIMARY KEY,
    exam_version_id TEXT NOT NULL,
    section_id TEXT NOT NULL,
    group_id TEXT,
    question_number INTEGER NOT NULL,
    section_question_number INTEGER NOT NULL,
    question_label TEXT NOT NULL,
    question_type TEXT NOT NULL,
    points REAL NOT NULL DEFAULT 0.25,
    order_index INTEGER NOT NULL,
    is_required INTEGER NOT NULL DEFAULT 1,
    stem_blocks_json TEXT NOT NULL DEFAULT '[]',
    choices_json TEXT NOT NULL DEFAULT '[]',
    statements_json TEXT NOT NULL DEFAULT '[]',
    answer_hint TEXT,
    needs_review INTEGER NOT NULL DEFAULT 0,
    review_note TEXT,
    FOREIGN KEY (exam_version_id) REFERENCES exam_versions(id),
    FOREIGN KEY (section_id) REFERENCES exam_sections(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exam_questions_version ON exam_questions(exam_version_id, order_index)`,
  `CREATE TABLE IF NOT EXISTS question_components (
    id TEXT PRIMARY KEY,
    question_id TEXT NOT NULL,
    exam_version_id TEXT NOT NULL,
    component_type TEXT NOT NULL,
    label TEXT,
    content_text TEXT,
    latex TEXT,
    asset_id TEXT,
    table_json TEXT,
    order_index INTEGER NOT NULL,
    FOREIGN KEY (question_id) REFERENCES exam_questions(id),
    FOREIGN KEY (exam_version_id) REFERENCES exam_versions(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_question_components_q ON question_components(question_id, order_index)`,
  `CREATE INDEX IF NOT EXISTS idx_question_components_ver ON question_components(exam_version_id)`,
  `CREATE TABLE IF NOT EXISTS question_answer_keys (
    id TEXT PRIMARY KEY,
    question_id TEXT NOT NULL UNIQUE,
    exam_version_id TEXT NOT NULL,
    correct_choice TEXT,
    true_false_keys_json TEXT,
    accepted_short_answers_json TEXT,
    normalization_rule_json TEXT,
    rubric_blocks_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (question_id) REFERENCES exam_questions(id),
    FOREIGN KEY (exam_version_id) REFERENCES exam_versions(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_answer_keys_version ON question_answer_keys(exam_version_id)`,
  `CREATE TABLE IF NOT EXISTS import_batches (
    id TEXT PRIMARY KEY,
    source_mode TEXT NOT NULL,
    total_files INTEGER NOT NULL DEFAULT 0,
    succeeded_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    needs_review_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    auto_publish INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT 'giaovien',
    created_at TEXT NOT NULL,
    completed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS import_jobs (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    relative_path TEXT,
    file_size INTEGER NOT NULL DEFAULT 0,
    content_sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    progress_percent INTEGER NOT NULL DEFAULT 0,
    step_message TEXT,
    exam_id TEXT,
    exam_version_id TEXT,
    version_number INTEGER,
    error_message TEXT,
    warnings_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (batch_id) REFERENCES import_batches(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_import_jobs_batch ON import_jobs(batch_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    student_code TEXT NOT NULL,
    normalized_code TEXT NOT NULL,
    full_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    pin_salt TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    UNIQUE(class_name, normalized_code)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_name, normalized_code)`,
  `CREATE TABLE IF NOT EXISTS exam_attempts (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    student_code TEXT NOT NULL,
    student_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    exam_id TEXT NOT NULL,
    exam_version_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    attempt_number INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'in_progress',
    started_at TEXT NOT NULL,
    submitted_at TEXT,
    expires_at TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    last_saved_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id),
    FOREIGN KEY (exam_id) REFERENCES exams(id),
    FOREIGN KEY (exam_version_id) REFERENCES exam_versions(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_exam ON exam_attempts(exam_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_student ON exam_attempts(student_id, exam_id)`,
  `CREATE TABLE IF NOT EXISTS attempt_answers (
    id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    selected_choice TEXT,
    true_false_answers_json TEXT,
    short_answer_raw TEXT,
    short_answer_normalized TEXT,
    essay_text TEXT,
    essay_asset_ids_json TEXT NOT NULL DEFAULT '[]',
    is_correct INTEGER,
    earned_points REAL NOT NULL DEFAULT 0,
    max_points REAL NOT NULL DEFAULT 0,
    teacher_comment TEXT,
    graded_by TEXT,
    graded_at TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(attempt_id, question_id),
    FOREIGN KEY (attempt_id) REFERENCES exam_attempts(id),
    FOREIGN KEY (question_id) REFERENCES exam_questions(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attempt_answers_attempt ON attempt_answers(attempt_id)`,
  `CREATE INDEX IF NOT EXISTS idx_attempt_answers_question ON attempt_answers(question_id)`,
  `CREATE TABLE IF NOT EXISTS exam_results (
    id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL UNIQUE,
    exam_id TEXT NOT NULL,
    exam_version_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    objective_score REAL NOT NULL DEFAULT 0,
    essay_score REAL NOT NULL DEFAULT 0,
    total_score REAL NOT NULL DEFAULT 0,
    max_score REAL NOT NULL DEFAULT 10,
    grading_status TEXT NOT NULL DEFAULT 'auto_graded',
    completed_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (attempt_id) REFERENCES exam_attempts(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_results_exam ON exam_results(exam_id, total_score DESC)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    summary TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON audit_logs(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS exam_assignments (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL,
    target_class TEXT NOT NULL,
    due_at TEXT,
    scoring_policy TEXT NOT NULL DEFAULT 'highest',
    is_required INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    created_by TEXT NOT NULL DEFAULT 'giaovien',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(exam_id, target_class),
    FOREIGN KEY (exam_id) REFERENCES exams(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exam_assignments_class ON exam_assignments(target_class, is_active)`,
  `CREATE TABLE IF NOT EXISTS exam_exemptions (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL,
    external_student_id TEXT NOT NULL,
    reason TEXT,
    created_by TEXT NOT NULL DEFAULT 'giaovien',
    created_at TEXT NOT NULL,
    UNIQUE(exam_id, external_student_id),
    FOREIGN KEY (exam_id) REFERENCES exams(id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_exam_exemptions_student ON exam_exemptions(external_student_id, exam_id)`,
];

const EXAMS_COLUMN_MIGRATIONS: Array<{ col: string; def: string }> = [
  { col: 'content_category', def: `TEXT NOT NULL DEFAULT 'unclassified'` },
  { col: 'periodic_term', def: `TEXT` },
  { col: 'chapter_name', def: `TEXT` },
  { col: 'lesson_name', def: `TEXT` },
  { col: 'curriculum_id', def: `TEXT` },
  { col: 'chapter_id', def: `TEXT` },
  { col: 'lesson_id', def: `TEXT` },
  { col: 'scope_note', def: `TEXT` },
  { col: 'exam_instructions', def: `TEXT` },
  { col: 'previous_status', def: `TEXT` },
  { col: 'deleted_at', def: `TEXT` },
];

const DEFAULT_SETTINGS: SystemSettings = {
  autoPublishOnCleanImport: false,
  defaultScoreReleaseMode: 'immediate',
  defaultAllowRetake: true,
  defaultEnableEssay: true,
  classList: [
    '6A', '6B', '6C',
    '7A', '7B', '7C',
    '8A', '8B', '8C',
    '9A', '9B', '9C',
    '10A', '10B', '10C',
    '11A', '11B', '11C',
    '12A', '12B', '12C',
    'TS10', 'TNTHPT',
  ],
  shortAnswerRules: DEFAULT_SHORT_ANSWER_CONFIG,
};

async function runMigrationsAndBackfill(client: Client): Promise<void> {
  // 1. Safe non-destructive column migrations on existing exams table
  const infoRes = await client.execute(`PRAGMA table_info(exams)`);
  const existingCols = new Set(infoRes.rows.map((r) => String(r.name)));

  for (const mig of EXAMS_COLUMN_MIGRATIONS) {
    if (!existingCols.has(mig.col)) {
      await client.execute(`ALTER TABLE exams ADD COLUMN ${mig.col} ${mig.def}`);
    }
  }

  await client.execute(
    `CREATE INDEX IF NOT EXISTS idx_exams_classification
     ON exams(status, grade, content_category, periodic_term, chapter_name, lesson_name)`
  );
  await client.execute(
    `CREATE INDEX IF NOT EXISTS idx_exams_ppct_ids
     ON exams(grade, content_category, chapter_id, lesson_id)`
  );

  // 1b. Non-destructive external student ID link for Google Sheets / trungtamanphuc sync
  const studentColsRes = await client.execute(`PRAGMA table_info(students)`);
  const studentCols = new Set(studentColsRes.rows.map((r) => String(r.name)));
  if (!studentCols.has('external_student_id')) {
    await client.execute(`ALTER TABLE students ADD COLUMN external_student_id TEXT`);
  }
  await client.execute(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_students_external_id
     ON students(external_student_id)
     WHERE external_student_id IS NOT NULL`
  );

  // 1c. Non-destructive is_pinned migration on exam_assignments
  const assignColsRes = await client.execute(`PRAGMA table_info(exam_assignments)`);
  const assignCols = new Set(assignColsRes.rows.map((r) => String(r.name)));
  if (!assignCols.has('is_pinned')) {
    await client.execute(
      `ALTER TABLE exam_assignments ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0`
    );
  }

  // 2. Fix any previously imported rubric_image assets so students can see solution figures after submitting
  await client.execute({
    sql: `UPDATE exam_assets SET access_level = 'public_exam' WHERE asset_type = 'rubric_image' AND access_level = 'teacher_only'`,
    args: [],
  });

  // 3. Ensure default settings & unified curriculum catalog exist
  const nowIso = new Date().toISOString();
  const existingSettings = await client.execute({
    sql: `SELECT key FROM system_settings WHERE key IN ('global', 'curriculum_catalog', 'essay_enabled_default_v1')`,
    args: [],
  });
  const presentKeys = new Set(existingSettings.rows.map((r) => String(r.key)));

  if (!presentKeys.has('global')) {
    await client.execute({
      sql: `INSERT INTO system_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
      args: ['global', JSON.stringify(DEFAULT_SETTINGS), nowIso],
    });
  } else {
    // One-time safe migration: upgrade legacy default class list (6A1..12A2) -> 6A..12C
    const gRow = await client.execute({
      sql: `SELECT value_json FROM system_settings WHERE key = 'global'`,
      args: [],
    });
    if (gRow.rows.length > 0) {
      try {
        const parsed = JSON.parse(String(gRow.rows[0].value_json)) as Partial<SystemSettings>;
        const list = Array.isArray(parsed.classList) ? parsed.classList : [];
        let changedGlobal = false;
        if (list.includes('6A1') && list.includes('12A2') && !list.includes('6A')) {
          parsed.classList = [...DEFAULT_SETTINGS.classList];
          changedGlobal = true;
        } else if (Array.isArray(parsed.classList)) {
          for (const extraCls of ['TS10', 'TNTHPT']) {
            if (!parsed.classList.includes(extraCls)) {
              parsed.classList.push(extraCls);
              changedGlobal = true;
            }
          }
        }
        if (!presentKeys.has('essay_enabled_default_v1') && parsed.defaultEnableEssay === false) {
          parsed.defaultEnableEssay = true;
          changedGlobal = true;
        }
        if (changedGlobal) {
          await client.execute({
            sql: `UPDATE system_settings SET value_json = ?, updated_at = ? WHERE key = 'global'`,
            args: [JSON.stringify(parsed), nowIso],
          });
        }
      } catch {
        // ignore malformed json
      }
    }
  }

  // One-time migration: enable Phần IV Tự luận on all previously uploaded exams that contain essay questions
  if (!presentKeys.has('essay_enabled_default_v1')) {
    await client.execute({
      sql: `UPDATE exams SET enable_essay = 1, updated_at = ?
            WHERE id IN (SELECT DISTINCT exam_id FROM exam_versions WHERE has_essay = 1)`,
      args: [nowIso],
    });
    await client.execute({
      sql: `INSERT INTO system_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
      args: ['essay_enabled_default_v1', '"done"', nowIso],
    });
  }
  if (!presentKeys.has('curriculum_catalog')) {
    await client.execute({
      sql: `INSERT INTO system_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
      args: ['curriculum_catalog', JSON.stringify(DEFAULT_CURRICULUM_CATALOG), nowIso],
    });
  }

  // 4. Non-destructive backfill of classification for pre-existing exams that haven't been classified yet
  const unclassifiedExams = await client.execute({
    sql: `SELECT id, exam_code, title, grade, topic FROM exams
          WHERE content_category = 'unclassified' AND periodic_term IS NULL AND chapter_name IS NULL`,
    args: [],
  });

  for (const row of unclassifiedExams.rows) {
    const detected = detectExamClassification({
      filename: `${String(row.exam_code)}.docx`,
      headerAndTitleText: `${String(row.title)}\nKhối ${String(row.grade)}\n${String(row.topic || '')}`,
      catalog: DEFAULT_CURRICULUM_CATALOG,
    });

    if (detected.contentCategory !== 'unclassified') {
      const derivedSemester =
        detected.periodicTerm
          ? PERIODIC_TERM_LABELS[detected.periodicTerm as PeriodicTerm]
          : 'Ôn tập thường xuyên';
      const derivedTopic =
        detected.lessonName ||
        detected.chapterName ||
        (detected.periodicTerm ? PERIODIC_TERM_LABELS[detected.periodicTerm] : 'Chưa phân loại');

      await client.execute({
        sql: `UPDATE exams
              SET grade = COALESCE(NULLIF(?, ''), grade),
                  content_category = ?,
                  periodic_term = ?,
                  chapter_name = ?,
                  lesson_name = ?,
                  semester = ?,
                  topic = ?
              WHERE id = ?`,
        args: [
          detected.grade,
          detected.contentCategory,
          detected.periodicTerm,
          detected.chapterName,
          detected.lessonName,
          derivedSemester,
          derivedTopic,
          String(row.id),
        ],
      });
    }
  }

  // 5. Non-destructive PPCT V5.7 ID backfill (preserves questions, attempts, and scores; never guesses ambiguous matches)
  const examsMissingIds = await client.execute({
    sql: `SELECT id, grade, content_category, chapter_name, lesson_name, curriculum_id, chapter_id, lesson_id
          FROM exams
          WHERE curriculum_id IS NULL
             OR (content_category = 'regular' AND chapter_name IS NOT NULL AND chapter_id IS NULL)`,
    args: [],
  });
  for (const row of examsMissingIds.rows) {
    const g = normalizeGradeCode(String(row.grade || ''));
    const cat = String(row.content_category || 'unclassified');
    if (!g) continue;
    if (cat === 'regular') {
      const resolved = resolveCurriculumIds({
        catalog: DEFAULT_CURRICULUM_CATALOG,
        grade: g,
        chapterId: row.chapter_id ? String(row.chapter_id) : null,
        chapterName: row.chapter_name ? String(row.chapter_name) : null,
        lessonId: row.lesson_id ? String(row.lesson_id) : null,
        lessonName: row.lesson_name ? String(row.lesson_name) : null,
      });
      await client.execute({
        sql: `UPDATE exams
              SET curriculum_id = ?,
                  chapter_id = COALESCE(chapter_id, ?),
                  lesson_id = COALESCE(lesson_id, ?)
              WHERE id = ?`,
        args: [
          resolved.curriculumId,
          resolved.exactChapterMatch ? resolved.chapterId : null,
          resolved.exactLessonMatch ? resolved.lessonId : null,
          String(row.id),
        ],
      });
    } else {
      const meta = getDefaultGradeCurriculumMeta(g);
      await client.execute({
        sql: `UPDATE exams SET curriculum_id = ? WHERE id = ? AND curriculum_id IS NULL`,
        args: [meta.curriculumId, String(row.id)],
      });
    }
  }
}

export async function getDb(): Promise<Client> {
  const client = getRawClient();
  if (!_schemaPromise) {
    _schemaPromise = (async () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        await client.execute(stmt);
      }
      await runMigrationsAndBackfill(client);
    })().catch((err) => {
      _schemaPromise = null;
      throw err;
    });
  }
  await _schemaPromise;
  return client;
}

function mergeCurriculumWithDefaults(
  stored: CurriculumMap,
  metaMap: Record<string, GradeCurriculumMeta & { isUploadedOverride?: boolean }>
): CurriculumMap {
  const merged: CurriculumMap = {};
  const allGrades = new Set([
    ...Object.keys(DEFAULT_CURRICULUM_CATALOG),
    ...Object.keys(stored || {}),
  ]);

  for (const g of allGrades) {
    const defChaps = DEFAULT_CURRICULUM_CATALOG[g] || [];
    const storedChaps = Array.isArray(stored?.[g]) ? stored[g] : [];
    const gradeMeta = metaMap[g];
    const hasUploadedOverride = Boolean(gradeMeta?.isUploadedOverride);
    const isCodeVerified = Boolean(DEFAULT_GRADE_CURRICULUM_META[g]?.ppctVerified);

    // For grades with uploaded PPCT override (e.g. Grade 6/8 uploaded by teacher), trust stored override completely
    if (hasUploadedOverride && storedChaps.length > 0) {
      merged[g] = storedChaps.map((c) => ({ ...c, ppctVerified: true }));
      continue;
    }

    const byName = new Map<string, (typeof defChaps)[number]>();

    for (const dc of defChaps) {
      byName.set(dc.chapterName.toLowerCase(), {
        ...dc,
        lessons: dc.lessons.map((l) => ({ ...l })),
      });
    }

    for (const sc of storedChaps) {
      if (!sc || !sc.chapterName) continue;
      const key = sc.chapterName.toLowerCase();
      const existing =
        byName.get(key) ||
        Array.from(byName.values()).find((c) => c.chapterNumber === sc.chapterNumber);
      if (!existing) {
        // For code-verified PPCT grades, ignore legacy unflagged extra chapters from pre-V5.7 backups
        if (isCodeVerified && !sc.lessons?.some((l) => l?.isCustom)) continue;
        byName.set(key, {
          chapterId: sc.chapterId,
          chapterNumber: sc.chapterNumber || byName.size + 1,
          chapterName: sc.chapterName,
          semester: sc.semester,
          ppctVerified: sc.ppctVerified,
          lessons: Array.isArray(sc.lessons) ? sc.lessons.map((l) => ({ ...l })) : [],
        });
      } else if (Array.isArray(sc.lessons)) {
        for (const sl of sc.lessons) {
          // For verified grades, only keep explicit custom lessons (so old pre-V5.7 merged lessons like stray Grade 11 B2 don't pollute PPCT)
          if (isCodeVerified && !sl?.isCustom) continue;
          if (
            sl?.lessonName &&
            !existing.lessons.some(
              (el) => el.lessonName.toLowerCase() === sl.lessonName.toLowerCase()
            )
          ) {
            existing.lessons.push({
              ...sl,
              lessonCode: sl.lessonCode || `CUSTOM_${existing.lessons.length + 1}`,
              lessonName: sl.lessonName,
            });
          }
        }
      }
    }

    merged[g] = Array.from(byName.values()).sort(
      (a, b) => a.chapterNumber - b.chapterNumber
    );
  }
  return merged;
}

export async function getCurriculumMetaMap(): Promise<
  Record<string, GradeCurriculumMeta & { isUploadedOverride?: boolean }>
> {
  const db = await getDb();
  const base: Record<string, GradeCurriculumMeta & { isUploadedOverride?: boolean }> = {};
  for (const [g, m] of Object.entries(DEFAULT_GRADE_CURRICULUM_META)) {
    base[g] = { ...m };
  }
  const res = await db.execute({
    sql: `SELECT value_json FROM system_settings WHERE key = 'curriculum_meta' LIMIT 1`,
    args: [],
  });
  if (res.rows.length === 0) return base;
  try {
    const parsed = JSON.parse(String(res.rows[0].value_json)) as Record<
      string,
      GradeCurriculumMeta & { isUploadedOverride?: boolean }
    >;
    for (const [g, m] of Object.entries(parsed || {})) {
      if (m && typeof m === 'object') {
        base[g] = { ...(base[g] || getDefaultGradeCurriculumMeta(g)), ...m };
      }
    }
    return base;
  } catch {
    return base;
  }
}

export async function saveGradePpctOverride(params: {
  grade: string;
  chapters: CurriculumMap[string];
  meta: GradeCurriculumMeta & { isUploadedOverride?: boolean };
}): Promise<{ catalog: CurriculumMap; metaMap: Record<string, GradeCurriculumMeta & { isUploadedOverride?: boolean }> }> {
  const grade = normalizeGradeCode(params.grade);
  const currentCatalog = await getCurriculumCatalog();
  const currentMeta = await getCurriculumMetaMap();
  const nextCatalog: CurriculumMap = {
    ...currentCatalog,
    [grade]: params.chapters,
  };
  const nextMeta = {
    ...currentMeta,
    [grade]: {
      ...params.meta,
      grade,
      isUploadedOverride: true,
    },
  };
  const nowIso = new Date().toISOString();
  const db = await getDb();
  await Promise.all([
    db.execute({
      sql: `INSERT INTO system_settings (key, value_json, updated_at)
            VALUES ('curriculum_catalog', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      args: [JSON.stringify(nextCatalog), nowIso],
    }),
    db.execute({
      sql: `INSERT INTO system_settings (key, value_json, updated_at)
            VALUES ('curriculum_meta', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      args: [JSON.stringify(nextMeta), nowIso],
    }),
  ]);
  return { catalog: nextCatalog, metaMap: nextMeta };
}

export async function getCurriculumCatalog(): Promise<CurriculumMap> {
  const db = await getDb();
  const [res, metaMap] = await Promise.all([
    db.execute({
      sql: `SELECT value_json FROM system_settings WHERE key = 'curriculum_catalog' LIMIT 1`,
      args: [],
    }),
    getCurriculumMetaMap(),
  ]);
  if (res.rows.length === 0) return DEFAULT_CURRICULUM_CATALOG;
  try {
    const parsed = JSON.parse(String(res.rows[0].value_json)) as CurriculumMap;
    return mergeCurriculumWithDefaults(parsed, metaMap);
  } catch {
    return DEFAULT_CURRICULUM_CATALOG;
  }
}

export async function upsertCurriculumEntry(params: {
  grade: string;
  chapterName: string;
  lessonName?: string | null;
}): Promise<CurriculumMap> {
  const catalog = await getCurriculumCatalog();
  const g = normalizeGradeCode(params.grade);
  const cName = params.chapterName.trim();
  const lName = (params.lessonName || '').trim();
  if (!g || !cName) return catalog;

  const gradeList = [...(catalog[g] || [])];
  let chap = gradeList.find((c) => c.chapterName.toLowerCase() === cName.toLowerCase());
  const prefix = g === 'TS10' || g === 'TNTHPT' ? g : `M${g}`;
  if (!chap) {
    const m = cName.match(/Chương\s*(\d+)/i);
    const nextNum = m ? Number(m[1]) : gradeList.length + 1;
    chap = {
      chapterId: `${prefix}-C${String(nextNum).padStart(2, '0')}`,
      chapterNumber: nextNum,
      chapterName: cName,
      lessons: [],
    };
    gradeList.push(chap);
  }

  if (lName && !chap.lessons.some((l) => l.lessonName.toLowerCase() === lName.toLowerCase())) {
    const bm = lName.match(/^Bài\s*(\d+)/i);
    const code = bm ? `B${bm[1]}` : `CUSTOM_${chap.lessons.length + 1}`;
    chap.lessons.push({
      lessonId: `${chap.chapterId || `${prefix}-C${String(chap.chapterNumber).padStart(2, '0')}`}-${code}`,
      lessonCode: code,
      lessonName: lName,
      isCustom: true,
      lessonType: 'topic',
    });
  }

  const updated: CurriculumMap = {
    ...catalog,
    [g]: gradeList,
  };

  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO system_settings (key, value_json, updated_at)
          VALUES ('curriculum_catalog', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [JSON.stringify(updated), new Date().toISOString()],
  });
  return updated;
}

export async function getSystemSettings(): Promise<SystemSettings> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT value_json FROM system_settings WHERE key = ?`,
    args: ['global'],
  });
  if (res.rows.length === 0) {
    return DEFAULT_SETTINGS;
  }
  try {
    const parsed = JSON.parse(String(res.rows[0].value_json)) as Partial<SystemSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      shortAnswerRules: {
        ...DEFAULT_SHORT_ANSWER_CONFIG,
        ...(parsed.shortAnswerRules || {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function updateSystemSettings(partial: Partial<SystemSettings>): Promise<SystemSettings> {
  const current = await getSystemSettings();
  const next: SystemSettings = {
    ...current,
    ...partial,
    shortAnswerRules: {
      ...current.shortAnswerRules,
      ...(partial.shortAnswerRules || {}),
    },
  };
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO system_settings (key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: ['global', JSON.stringify(next), new Date().toISOString()],
  });
  return next;
}

export async function getCatalogVersion(): Promise<string> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT value_json FROM system_settings WHERE key = 'catalog_version' LIMIT 1`,
    args: [],
  });
  if (res.rows.length === 0) return 'v1';
  try {
    return String(JSON.parse(String(res.rows[0].value_json)) || 'v1');
  } catch {
    return String(res.rows[0].value_json || 'v1');
  }
}

export async function bumpCatalogVersion(): Promise<string> {
  const db = await getDb();
  const nextVer = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  await db.execute({
    sql: `INSERT INTO system_settings (key, value_json, updated_at)
          VALUES ('catalog_version', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [JSON.stringify(nextVer), new Date().toISOString()],
  });
  return nextVer;
}

export async function writeAuditLog(params: {
  action: string;
  actorRole: 'teacher' | 'sync_agent' | 'student' | 'system';
  actorName: string;
  targetType: string;
  targetId?: string | null;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO audit_logs (id, action, actor_role, actor_name, target_type, target_id, summary, details_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      crypto.randomUUID(),
      params.action,
      params.actorRole,
      params.actorName,
      params.targetType,
      params.targetId ?? null,
      params.summary,
      JSON.stringify(params.details ?? {}),
      new Date().toISOString(),
    ],
  });
}
