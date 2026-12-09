import { head, put } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface StoredAssetResult {
  storageProvider: 'vercel-blob' | 'local';
  storagePath: string;
  publicUrl: string | null;
  sha256: string;
  byteSize: number;
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFC')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90) || 'asset.bin';
}

export function sha256Hex(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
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

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (blobToken) {
    // Prefix teacher_only files with an unguessable 128-bit secret path and NEVER return their URL to student APIs;
    // all asset delivery goes through authenticated /api/assets/[id] which enforces RBAC.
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

  // Persistent local filesystem storage (local dev / VPS / self-hosted)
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
  storageProvider: string;
  storagePath: string;
  accessLevel: string;
}): Promise<{ data: Buffer | ReadableStream<Uint8Array>; size?: number } | null> {
  if (params.storageProvider === 'vercel-blob') {
    const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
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
  // Best-effort writing to NGAN_HANG_DE/DA_NHAP or NGAN_HANG_DE/LOI_CAN_XU_LY when running on local machine / writable host.
  // Never deletes or moves the original file in CHO_NHAP!
  if (process.env.VERCEL) return;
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
