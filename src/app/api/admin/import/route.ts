import { metric } from '@vercel/functions';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { requireTeacherOrSyncAgent } from '@/lib/auth';
import { bumpCatalogVersion, getDb, getSystemSettings, upsertCurriculumEntry } from '@/lib/db';
import {
  analyzeDocxBeforeImport,
  createImportBatch,
  finalizeImportBatch,
  importSingleDocxInBatch,
  type ImportClassificationOverride,
} from '@/lib/docx/importer';

export async function GET(req: NextRequest) {
  const auth = await requireTeacherOrSyncAgent(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Không có quyền truy cập.' }, { status: 401 });
  }

  const db = await getDb();
  const batchId = req.nextUrl.searchParams.get('batchId');

  if (batchId) {
    const [batchRes, jobsRes] = await Promise.all([
      db.execute({
        sql: `SELECT * FROM import_batches WHERE id = ? LIMIT 1`,
        args: [batchId],
      }),
      db.execute({
        sql: `SELECT * FROM import_jobs WHERE batch_id = ? ORDER BY created_at ASC`,
        args: [batchId],
      }),
    ]);

    if (batchRes.rows.length === 0) {
      return NextResponse.json({ error: 'Không tìm thấy lô nạp đề.' }, { status: 404 });
    }

    return NextResponse.json({
      batch: batchRes.rows[0],
      jobs: jobsRes.rows.map((j) => ({
        ...j,
        warnings: JSON.parse(String(j.warnings_json || '[]')),
      })),
    });
  }

  // List recent batches + jobs
  const batchesRes = await db.execute({
    sql: `SELECT * FROM import_batches ORDER BY created_at DESC LIMIT 15`,
    args: [],
  });

  const recentJobsRes = await db.execute({
    sql: `SELECT * FROM import_jobs ORDER BY created_at DESC LIMIT 60`,
    args: [],
  });

  return NextResponse.json({
    batches: batchesRes.rows,
    recentJobs: recentJobsRes.rows.map((j) => ({
      ...j,
      warnings: JSON.parse(String(j.warnings_json || '[]')),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireTeacherOrSyncAgent(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Không có quyền truy cập.' }, { status: 401 });
  }

  const contentType = req.headers.get('content-type') || '';

  // JSON action endpoints: init_batch | finalize_batch | scan_local_folder
  if (contentType.includes('application/json')) {
    const body = (await req.json()) as {
      action: 'init_batch' | 'finalize_batch' | 'scan_local_folder';
      sourceMode?: 'admin_files' | 'admin_folder' | 'folder_sync_agent' | 'local_inbox_scan';
      files?: Array<{ filename: string; relativePath?: string; size?: number }>;
      batchId?: string;
      autoPublish?: boolean;
      enableEssay?: boolean;
      folderKind?: 'CHO_NHAP' | 'MAU_DE';
    };

    const db = await getDb();
    const settings = await getSystemSettings();

    if (body.action === 'init_batch') {
      const files = body.files || [];
      const autoPub =
        body.autoPublish !== undefined
          ? body.autoPublish
          : settings.autoPublishOnCleanImport;
      const batchId = await createImportBatch({
        sourceMode: body.sourceMode || 'admin_files',
        totalFiles: files.length,
        autoPublish: autoPub,
        createdBy: auth.actorName,
      });

      const now = new Date().toISOString();
      const createdJobs: Array<{ jobId: string; filename: string; relativePath: string }> = [];
      for (const f of files) {
        const jobId = crypto.randomUUID();
        const rel = f.relativePath || f.filename;
        await db.execute({
          sql: `INSERT INTO import_jobs
                (id, batch_id, filename, relative_path, file_size, status, progress_percent, step_message, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'queued', 0, 'Đang chờ xử lý...', ?, ?)`,
          args: [jobId, batchId, f.filename, rel, f.size || 0, now, now],
        });
        createdJobs.push({ jobId, filename: f.filename, relativePath: rel });
      }

      return NextResponse.json({ batchId, jobs: createdJobs });
    }

    if (body.action === 'finalize_batch' && body.batchId) {
      await finalizeImportBatch(body.batchId);
      await bumpCatalogVersion();
      const batchRes = await db.execute({
        sql: `SELECT * FROM import_batches WHERE id = ?`,
        args: [body.batchId],
      });
      return NextResponse.json({ batch: batchRes.rows[0] || null });
    }

    if (body.action === 'scan_local_folder') {
      if (process.env.VERCEL) {
        return NextResponse.json(
          {
            error:
              'Trên máy chủ đám mây Vercel, vui lòng dùng nút "Chọn thư mục" trên trình duyệt hoặc chạy công cụ đồng bộ thư mục tools/sync_folder.py trên máy tính của giáo viên.',
          },
          { status: 400 }
        );
      }

      const folderDir =
        body.folderKind === 'MAU_DE'
          ? path.resolve(process.cwd(), 'Mau de')
          : path.resolve(
              process.cwd(),
              process.env.LOCAL_IMPORT_ROOT || './NGAN_HANG_DE',
              'CHO_NHAP'
            );

      let entries: Array<{ name: string; fullPath: string }> = [];
      try {
        const raw = await fs.readdir(folderDir, { withFileTypes: true });
        entries = raw
          .filter(
            (e) =>
              e.isFile() &&
              e.name.toLowerCase().endsWith('.docx') &&
              !e.name.startsWith('~$')
          )
          .map((e) => ({ name: e.name, fullPath: path.join(folderDir, e.name) }));
      } catch {
        return NextResponse.json(
          { error: `Không đọc được thư mục ${folderDir}.` },
          { status: 404 }
        );
      }

      if (entries.length === 0) {
        return NextResponse.json({
          batchId: null,
          outcomes: [],
          message: `Không có tệp .docx nào trong thư mục ${folderDir}.`,
        });
      }

      const autoPub =
        body.autoPublish !== undefined
          ? body.autoPublish
          : settings.autoPublishOnCleanImport;
      const enableEssay =
        body.enableEssay !== undefined ? body.enableEssay : settings.defaultEnableEssay;

      const batchId = await createImportBatch({
        sourceMode: 'local_inbox_scan',
        totalFiles: entries.length,
        autoPublish: autoPub,
        createdBy: auth.actorName,
      });

      const outcomes = [];
      for (const entry of entries) {
        // Read-only copy from original path — NEVER moves or deletes original file!
        const buf = await fs.readFile(entry.fullPath);
        const outcome = await importSingleDocxInBatch(batchId, {
          filename: entry.name,
          relativePath: entry.name,
          buffer: buf,
          autoPublish: autoPub,
          enableEssay,
          actorRole: auth.actorRole,
          actorName: auth.actorName,
        });
        outcomes.push(outcome);
      }

      await finalizeImportBatch(batchId);
      return NextResponse.json({ batchId, outcomes });
    }

    return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
  }

  // Multipart form-data upload (mode = 'analyze' OR actual import)
  const form = await req.formData();
  const mode = String(form.get('mode') || 'import');

  const uploadedFiles = form.getAll('files').filter((x): x is File => x instanceof File);
  const singleFile = form.get('file');
  if (singleFile instanceof File) {
    uploadedFiles.push(singleFile);
  }

  if (uploadedFiles.length === 0) {
    return NextResponse.json(
      { error: 'Không nhận được tệp Word (.docx) nào trong yêu cầu.' },
      { status: 400 }
    );
  }

  let relPathsList: string[] = [];
  const rawRelPaths = form.get('relativePaths');
  if (rawRelPaths) {
    try {
      const parsed = JSON.parse(String(rawRelPaths));
      if (Array.isArray(parsed)) relPathsList = parsed.map((x) => String(x || ''));
    } catch {
      relPathsList = [];
    }
  }

  // Fast non-destructive classification analysis before saving
  if (mode === 'analyze') {
    const startedAt = performance.now();
    const relPathHint = form.get('relativePath') ? String(form.get('relativePath')) : undefined;
    const previews = [];
    for (let idx = 0; idx < uploadedFiles.length; idx++) {
      const file = uploadedFiles[idx];
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const itemRelPath =
        relPathsList[idx] ||
        (uploadedFiles.length === 1 ? relPathHint || file.name : file.name);
      const preview = await analyzeDocxBeforeImport(buffer, file.name, itemRelPath);
      previews.push(preview);
    }
    metric('exams.analyzed', previews.length, { outcome: 'success' });
    metric('exams.analyze_duration_ms', performance.now() - startedAt);
    return NextResponse.json({ previews });
  }

  const settings = await getSystemSettings();

  const autoPublishRaw = form.get('autoPublish');
  const autoPublish =
    autoPublishRaw !== null
      ? String(autoPublishRaw) === 'true'
      : settings.autoPublishOnCleanImport;

  const enableEssayRaw = form.get('enableEssay');
  const enableEssay =
    enableEssayRaw !== null
      ? String(enableEssayRaw) === 'true'
      : settings.defaultEnableEssay;

  const activateNewVersionRaw = form.get('activateNewVersion');
  const activateNewVersion =
    activateNewVersionRaw !== null ? String(activateNewVersionRaw) !== 'false' : true;

  const targetExamId = form.get('targetExamId')
    ? String(form.get('targetExamId'))
    : null;
  const precreatedJobId = form.get('jobId') ? String(form.get('jobId')) : undefined;
  let batchId = form.get('batchId') ? String(form.get('batchId')) : '';

  let classificationOverride: ImportClassificationOverride | null = null;
  const rawOverride = form.get('classificationOverride');
  if (rawOverride) {
    try {
      classificationOverride = JSON.parse(String(rawOverride)) as ImportClassificationOverride;
      if (
        classificationOverride?.grade &&
        classificationOverride.contentCategory === 'regular' &&
        classificationOverride.chapterName
      ) {
        await upsertCurriculumEntry({
          grade: classificationOverride.grade,
          chapterName: classificationOverride.chapterName,
          lessonName: classificationOverride.lessonName,
        });
      }
    } catch {
      classificationOverride = null;
    }
  }

  const autoFinalize = !batchId;
  if (!batchId) {
    batchId = await createImportBatch({
      sourceMode:
        auth.actorRole === 'sync_agent' ? 'folder_sync_agent' : 'admin_files',
      totalFiles: uploadedFiles.length,
      autoPublish,
      createdBy: auth.actorName,
    });
  }

  const outcomes = [];
  for (let idx = 0; idx < uploadedFiles.length; idx++) {
    const file = uploadedFiles[idx];
    const relPath =
      relPathsList[idx] || String(form.get('relativePath') || file.name);
    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    const outcome = await importSingleDocxInBatch(
      batchId,
      {
        filename: file.name,
        relativePath: relPath,
        buffer,
        targetExamId,
        autoPublish,
        enableEssay,
        activateNewVersion,
        classificationOverride: uploadedFiles.length === 1 ? classificationOverride : null,
        actorRole: auth.actorRole,
        actorName: auth.actorName,
      },
      uploadedFiles.length === 1 ? precreatedJobId : undefined
    );
    outcomes.push(outcome);
  }

  if (autoFinalize) {
    await finalizeImportBatch(batchId);
  }
  await bumpCatalogVersion();

  return NextResponse.json({
    batchId,
    outcomes,
  });
}
