import { metric } from '@vercel/functions';
import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { getDb, writeAuditLog } from '@/lib/db';
import { storeAssetBuffer } from '@/lib/storage';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

/**
 * Cho phép giáo viên tải ảnh hình học mới hoặc ảnh công thức thay thế khi sửa câu hỏi / sửa công thức.
 */
export async function POST(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get('file');
  const examVersionId = form.get('examVersionId') ? String(form.get('examVersionId')) : null;
  const assetKind = String(form.get('assetKind') || 'question_image') as
    | 'question_image'
    | 'formula_image';

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Vui lòng chọn tệp ảnh hợp lệ.' }, { status: 400 });
  }

  let mime = (file.type || '').toLowerCase();
  if (!mime) {
    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (ext === 'png') mime = 'image/png';
    else if (ext === 'jpg' || ext === 'jpeg') mime = 'image/jpeg';
    else if (ext === 'svg') mime = 'image/svg+xml';
    else if (ext === 'webp') mime = 'image/webp';
    else if (ext === 'gif') mime = 'image/gif';
  }

  if (!ALLOWED_IMAGE_MIMES.has(mime)) {
    return NextResponse.json(
      { error: 'Chỉ hỗ trợ tệp ảnh PNG, JPG, WEBP, GIF hoặc SVG.' },
      { status: 400 }
    );
  }

  if (file.size > 4 * 1024 * 1024) {
    return NextResponse.json(
      { error: 'Kích thước ảnh vượt quá 4 MB. Vui lòng chọn ảnh nhẹ hơn.' },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const assetId = crypto.randomUUID();

  const stored = await storeAssetBuffer({
    assetId,
    category: assetKind === 'formula_image' ? 'formulas' : 'figures',
    originalName: file.name,
    mimeType: mime,
    buffer,
    accessLevel: 'public_exam',
  });

  const db = await getDb();
  const nowIso = new Date().toISOString();

  await db.execute({
    sql: `INSERT INTO exam_assets
          (id, exam_version_id, asset_type, original_name, mime_type, byte_size, sha256, width, height, storage_provider, storage_path, public_url, access_level, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public_exam', ?)`,
    args: [
      assetId,
      examVersionId,
      assetKind,
      file.name,
      mime,
      stored.byteSize,
      stored.sha256,
      stored.width ?? null,
      stored.height ?? null,
      stored.storageProvider,
      stored.storagePath,
      stored.publicUrl,
      nowIso,
    ],
  });

  await writeAuditLog({
    action: 'upload_asset',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'asset',
    targetId: assetId,
    summary: `Tải lên ${assetKind === 'formula_image' ? 'ảnh công thức' : 'hình vẽ'} "${file.name}"`,
  });

  metric('assets.uploaded', 1, { kind: assetKind });
  return NextResponse.json({
    assetId,
    url: `/api/assets/${assetId}`,
    width: stored.width ?? null,
    height: stored.height ?? null,
    originalName: file.name,
  });
}
