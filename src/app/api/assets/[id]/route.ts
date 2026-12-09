import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { readAssetStreamOrBuffer } from '@/lib/storage';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT * FROM exam_assets WHERE id = ? LIMIT 1`,
    args: [id],
  });

  if (res.rows.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy tài nguyên.' }, { status: 404 });
  }

  const asset = res.rows[0];
  const accessLevel = String(asset.access_level || 'public_exam');

  if (accessLevel === 'teacher_only') {
    const teacher = await getTeacherSession();
    if (!teacher) {
      return NextResponse.json(
        { error: 'Tài nguyên này chỉ dành cho giáo viên.' },
        { status: 403 }
      );
    }
  }

  const etag = `"${String(asset.sha256 || id)}"`;
  if (req.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304 });
  }

  const loaded = await readAssetStreamOrBuffer({
    assetId: id,
    storageProvider: String(asset.storage_provider),
    storagePath: String(asset.storage_path),
    accessLevel,
  });

  if (!loaded) {
    return NextResponse.json(
      { error: 'Tệp tài nguyên không tồn tại trong kho lưu trữ.' },
      { status: 404 }
    );
  }

  const headers = new Headers();
  headers.set('Content-Type', String(asset.mime_type || 'application/octet-stream'));
  headers.set('ETag', etag);
  headers.set(
    'Cache-Control',
    accessLevel === 'teacher_only'
      ? 'private, max-age=300'
      : 'public, max-age=31536000, immutable'
  );

  const wantDownload = req.nextUrl.searchParams.get('download') === '1';
  if (wantDownload || String(asset.asset_type) === 'source_docx') {
    const encodedName = encodeURIComponent(String(asset.original_name || 'de-toan.docx'));
    headers.set(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodedName}`
    );
  }

  if (Buffer.isBuffer(loaded.data)) {
    return new NextResponse(new Uint8Array(loaded.data), {
      status: 200,
      headers,
    });
  }

  return new NextResponse(loaded.data, {
    status: 200,
    headers,
  });
}
