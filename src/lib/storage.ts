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
  width?: number | null;
  height?: number | null;
}

/**
 * Chuẩn hóa tên file có dấu tiếng Việt, khoảng trắng và ký tự đặc biệt thành ASCII an toàn
 * để đường dẫn tệp không bao giờ lỗi trên trình duyệt điện thoại (Safari / Chrome / Zalo WebView).
 */
export function sanitizeFileName(name: string): string {
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd');
  return (
    ascii
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 90) || 'asset.bin'
  );
}

export function sha256Hex(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Đọc kích thước gốc (width, height) của ảnh PNG / JPEG / GIF / SVG để hiển thị đúng tỷ lệ trên điện thoại,
 * tránh nhảy khung (CLS) và nhận biết các hình tia số / trục số quá rộng.
 */
export function probeImageDimensions(
  buffer: Buffer,
  mimeType: string
): { width: number | null; height: number | null } {
  try {
    // PNG: 8-byte signature + IHDR chunk (width @ 16, height @ 20 big-endian)
    if (
      mimeType === 'image/png' &&
      buffer.length >= 24 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50
    ) {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }

    // GIF: "GIF87a" / "GIF89a", width @ 6, height @ 8 little-endian
    if (mimeType === 'image/gif' && buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'GIF') {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      };
    }

    // JPEG: scan SOF0/SOF2 markers (0xFFC0..0xFFC3)
    if ((mimeType === 'image/jpeg' || mimeType === 'image/jpg') && buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker >= 0xc0 && marker <= 0xc3) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          };
        }
        if (marker === 0xd9 || marker === 0xda) break;
        const segLen = buffer.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }

    // SVG: check width/height or viewBox
    if (mimeType === 'image/svg+xml') {
      const headStr = buffer.subarray(0, 1024).toString('utf8');
      const vb = headStr.match(/viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i);
      if (vb) {
        return {
          width: Math.round(Number(vb[3])) || null,
          height: Math.round(Number(vb[4])) || null,
        };
      }
    }
  } catch {
    // ignore probe errors
  }
  return { width: null, height: null };
}

function resolveVercelBlobToken(): string {
  const direct = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (direct) return direct;
  for (const [k, rawV] of Object.entries(process.env)) {
    const v = rawV?.trim();
    if (!v) continue;
    if (k.endsWith('_READ_WRITE_TOKEN') || v.startsWith('vercel_blob_rw_')) {
      return v;
    }
  }
  return '';
}

async function saveBackupBlobInDb(assetId: string, buffer: Buffer): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO exam_asset_blobs (asset_id, data_base64, byte_size, created_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(asset_id) DO UPDATE SET
            data_base64 = excluded.data_base64,
            byte_size = excluded.byte_size`,
    args: [
      assetId,
      buffer.toString('base64'),
      buffer.byteLength,
      new Date().toISOString(),
    ],
  });
}

async function loadBackupBlobFromDb(assetId: string): Promise<Buffer | null> {
  if (!assetId) return null;
  try {
    const db = await getDb();
    const res = await db.execute({
      sql: `SELECT data_base64 FROM exam_asset_blobs WHERE asset_id = ? LIMIT 1`,
      args: [assetId],
    });
    if (res.rows.length === 0) return null;
    return Buffer.from(String(res.rows[0].data_base64), 'base64');
  } catch {
    return null;
  }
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
  const dims = probeImageDimensions(params.buffer, params.mimeType);

  // Mirror images/formulas (<= 3 MB) in DB on serverless so mobile devices NEVER encounter missing images
  // even if a Blob token is rotated or reconfigured!
  const shouldMirrorInDb =
    isServerlessReadOnlyFs() &&
    params.category !== 'docx' &&
    params.buffer.byteLength <= 3 * 1024 * 1024;

  // 1. Prefer Vercel Blob when BLOB_READ_WRITE_TOKEN is available
  const blobToken = resolveVercelBlobToken();
  if (blobToken) {
    try {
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
      if (shouldMirrorInDb) {
        await saveBackupBlobInDb(params.assetId, params.buffer).catch(() => undefined);
      }
      return {
        storageProvider: 'vercel-blob',
        storagePath: uploaded.url,
        publicUrl: `/api/assets/${params.assetId}`,
        sha256,
        byteSize: params.buffer.byteLength,
        width: dims.width,
        height: dims.height,
      };
    } catch {
      // Fall through cleanly to Turso DB asset store if Blob put fails
    }
  }

  // 2. Serverless fallback (Turso / LibSQL dedicated binary table)
  if (isServerlessReadOnlyFs()) {
    await saveBackupBlobInDb(params.assetId, params.buffer);
    return {
      storageProvider: 'turso-db',
      storagePath: `turso-blob://${params.assetId}`,
      publicUrl: `/api/assets/${params.assetId}`,
      sha256,
      byteSize: params.buffer.byteLength,
      width: dims.width,
      height: dims.height,
    };
  }

  // 3. Persistent local filesystem storage (local PC / VPS)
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
    width: dims.width,
    height: dims.height,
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
      if (meta?.url) targetUrl = meta.url;
    }

    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      // IMPORTANT FIX: Public Vercel Blob URLs (*.public.blob.vercel-storage.com) MUST NOT send Authorization header!
      const isPrivateStoreUrl = targetUrl.includes('.private.blob.vercel-storage.com');
      let resp = await fetch(targetUrl, {
        headers:
          isPrivateStoreUrl && blobToken
            ? { Authorization: `Bearer ${blobToken}` }
            : undefined,
      }).catch(() => null);

      // Retry opposite auth header mode if needed
      if ((!resp || !resp.ok) && blobToken) {
        resp = await fetch(targetUrl, {
          headers: !isPrivateStoreUrl
            ? { Authorization: `Bearer ${blobToken}` }
            : undefined,
        }).catch(() => null);
      }

      if (resp && resp.ok) {
        // Read into Buffer so mobile browsers (iOS Safari / Zalo WebView) receive exact Content-Length!
        const arrBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrBuf);
        return { data: buf, size: buf.byteLength };
      }
    }

    // Fallback to DB mirror if available
    if (params.assetId) {
      const backup = await loadBackupBlobFromDb(params.assetId);
      if (backup) return { data: backup, size: backup.byteLength };
    }
    return null;
  }

  if (params.storageProvider === 'turso-db') {
    const idFromPath = params.storagePath.startsWith('turso-blob://')
      ? params.storagePath.slice('turso-blob://'.length)
      : params.assetId || '';
    const buf = await loadBackupBlobFromDb(idFromPath);
    if (!buf) return null;
    return { data: buf, size: buf.byteLength };
  }

  if (isServerlessReadOnlyFs()) {
    if (params.assetId) {
      const backup = await loadBackupBlobFromDb(params.assetId);
      if (backup) return { data: backup, size: backup.byteLength };
    }
    return null;
  }

  const absPath = path.isAbsolute(params.storagePath)
    ? params.storagePath
    : path.resolve(process.cwd(), params.storagePath);
  try {
    const buf = await fs.readFile(absPath);
    return { data: buf, size: buf.byteLength };
  } catch {
    if (params.assetId) {
      const backup = await loadBackupBlobFromDb(params.assetId);
      if (backup) return { data: backup, size: backup.byteLength };
    }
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
