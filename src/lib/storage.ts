import { head, put } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDb, isServerlessReadOnlyFs } from './db';

export interface StoredAssetResult {
  storageProvider: 'vercel-blob' | 'turso-db' | 'local';
  storagePath: string;
  publicUrl: string | null;
  sha256: string;
  byteSize: number;
}

function sanitizeFileName(name: string): string {
  return (
    name
      .normalize('NFC')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 90) || 'asset.bin'
  );
}

export function sha256Hex(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function resolveVercelBlobToken(): string {
  const direct = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (direct) return direct;
  // Support custom-prefixed Vercel Blob tokens (e.g. KHO_FILE_DE_TOAN_READ_WRITE_TOKEN)
  for (const [k, rawV] of Object.entries(process.env)) {
    const v = rawV?.trim();
    if (!v) continue;
    if (k.endsWith('_READ_WRITE_TOKEN') || v.startsWith('vercel_blob_rw_')) {
      return v;
    }
  }
  return '';
}

export async function storeAssetBuffer(params: {
  assetId: string;
  category: 'docx' | 'figures' | 'formulas' | 'student_uploads';
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  accessLevel: 'teacher_only' | 'public_exam';
}): Promise<StoredAssetResult> {
  const sha256 = sha256Hex(params.buffer);
  const safeName = sanitizeFileName(params.originalName);
  const key = `${params.category}/${params.assetId}_${safeName}`;

  // 1. Prefer Vercel Blob when BLOB_READ_WRITE_TOKEN (or *_READ_WRITE_TOKEN) is available
  const blobToken = resolveVercelBlobToken();
  if (blobToken) {
    const prefix =
      params.accessLevel === 'teacher_only'
        ? `private_${crypto.randomBytes(16).toString('hex')}/`
        : '';
    const uploaded = await put(`${prefix}${key}`, params.buffer, {
      access: 'public',
      contentType: params.mimeType,
      addRandomSuffix: true,
      token: blobToken,
    });
    return {
      storageProvider: 'vercel-blob',
      storagePath: uploaded.url,
      publicUrl: `/api/assets/${params.assetId}`,
      sha256,
      byteSize: params.buffer.byteLength,
    };
  }

  // 2. On Vercel Serverless (where /var/task is read-only) when Vercel Blob is not yet connected:
  //    persist binary asset in dedicated `exam_asset_blobs` table in Turso so imports succeed 100%!
  if (isServerlessReadOnlyFs()) {
    const db = await getDb();
    await db.execute({
      sql: `INSERT INTO exam_asset_blobs (asset_id, data_base64, byte_size, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(asset_id) DO UPDATE SET
              data_base64 = excluded.data_base64,
              byte_size = excluded.byte_size`,
      args: [
        params.assetId,
        params.buffer.toString('base64'),
        params.buffer.byteLength,
        new Date().toISOString(),
      ],
    });
    return {
      storageProvider: 'turso-db',
      storagePath: `turso-blob://${params.assetId}`,
      publicUrl: `/api/assets/${params.assetId}`,
      sha256,
      byteSize: params.buffer.byteLength,
    };
  }

  // 3. Persistent local filesystem storage (local PC / VPS / self-hosted)
  const baseDir = path.resolve(process.cwd(), 'data', 'storage', params.category);
  await fs.mkdir(baseDir, { recursive: true });
  const diskPath = path.join(baseDir, `${params.assetId}_${safeName}`);
  await fs.writeFile(diskPath, params.buffer);

  return {
    storageProvider: 'local',
    storagePath: path.relative(process.cwd(), diskPath).replace(/\\/g, '/'),
    publicUrl: `/api/assets/${params.assetId}`,
    sha256,
    byteSize: params.buffer.byteLength,
  };
}

export async function readAssetStreamOrBuffer(params: {
  assetId?: string;
  storageProvider: string;
  storagePath: string;
  accessLevel: string;
}): Promise<{ data: Buffer | ReadableStream<Uint8Array>; size?: number } | null> {
  if (params.storageProvider === 'vercel-blob') {
    const blobToken = resolveVercelBlobToken();
    let targetUrl = params.storagePath;
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      const meta = await head(targetUrl, { token: blobToken }).catch(() => null);
      if (!meta) return null;
      targetUrl = meta.url;
    }
    const resp = await fetch(targetUrl, {
      headers: blobToken ? { Authorization: `Bearer ${blobToken}` } : undefined,
    });
    if (!resp.ok || !resp.body) return null;
    return { data: resp.body };
  }

  if (params.storageProvider === 'turso-db') {
    const idFromPath = params.storagePath.startsWith('turso-blob://')
      ? params.storagePath.slice('turso-blob://'.length)
      : params.assetId || '';
    if (!idFromPath) return null;
    const db = await getDb();
    const res = await db.execute({
      sql: `SELECT data_base64 FROM exam_asset_blobs WHERE asset_id = ? LIMIT 1`,
      args: [idFromPath],
    });
    if (res.rows.length === 0) return null;
    const buf = Buffer.from(String(res.rows[0].data_base64), 'base64');
    return { data: buf, size: buf.byteLength };
  }

  if (isServerlessReadOnlyFs()) {
    return null;
  }

  const absPath = path.isAbsolute(params.storagePath)
    ? params.storagePath
    : path.resolve(process.cwd(), params.storagePath);
  try {
    const buf = await fs.readFile(absPath);
    return { data: buf, size: buf.byteLength };
  } catch {
    return null;
  }
}

export async function writeLocalImportFolderReport(params: {
  kind: 'DA_NHAP' | 'LOI_CAN_XU_LY';
  filename: string;
  reportData: Record<string, unknown>;
  copyBuffer?: Buffer;
}): Promise<void> {
  if (isServerlessReadOnlyFs()) return;
  try {
    const rootDir = path.resolve(process.cwd(), process.env.LOCAL_IMPORT_ROOT || './NGAN_HANG_DE');
    const targetDir = path.join(rootDir, params.kind);
    await fs.mkdir(targetDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeBase = sanitizeFileName(params.filename);
    const reportPath = path.join(targetDir, `${stamp}_${safeBase}.report.json`);
    await fs.writeFile(reportPath, JSON.stringify(params.reportData, null, 2), 'utf8');
    if (params.copyBuffer && params.kind === 'DA_NHAP') {
      const copyPath = path.join(targetDir, `${safeBase}`);
      try {
        await fs.access(copyPath);
      } catch {
        await fs.writeFile(copyPath, params.copyBuffer);
      }
    }
  } catch {
    // Ignore read-only filesystem errors cleanly
  }
}
