import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import { requireTeacherOrSyncAgent } from '@/lib/auth';
import {
  getCurriculumCatalog,
  getCurriculumMetaMap,
  upsertCurriculumEntry,
  writeAuditLog,
} from '@/lib/db';

export async function GET() {
  const startedAt = performance.now();
  try {
    const [catalog, meta] = await Promise.all([
      getCurriculumCatalog(),
      getCurriculumMetaMap(),
    ]);
    metric('curriculum.fetched', 1, { outcome: 'success' });
    metric('curriculum.latency_ms', performance.now() - startedAt);
    return NextResponse.json({ catalog, meta });
  } catch {
    metric('curriculum.fetched', 1, { outcome: 'error' });
    return NextResponse.json(
      { error: 'Không tải được danh mục chương trình.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  const auth = await requireTeacherOrSyncAgent(req);
  if (!auth.authorized) {
    metric('curriculum.updated', 1, { outcome: 'unauthorized' });
    return NextResponse.json({ error: 'Không có quyền truy cập.' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      grade?: string;
      chapterName?: string;
      lessonName?: string | null;
    };
    const grade = String(body.grade || '').trim();
    const chapterName = String(body.chapterName || '').trim();
    const lessonName = body.lessonName ? String(body.lessonName).trim() : null;

    if (!grade || !chapterName) {
      metric('curriculum.updated', 1, { outcome: 'validation_error' });
      return NextResponse.json(
        { error: 'Vui lòng chọn Khối lớp và nhập Tên chương.' },
        { status: 400 }
      );
    }

    const catalog = await upsertCurriculumEntry({
      grade,
      chapterName,
      lessonName,
    });

    await writeAuditLog({
      action: 'update_curriculum_catalog',
      actorRole: auth.actorRole,
      actorName: auth.actorName,
      targetType: 'curriculum',
      targetId: grade,
      summary: `Bổ sung danh mục Toán ${grade}: ${chapterName}${lessonName ? ` → ${lessonName}` : ''}`,
      details: { grade, chapterName, lessonName },
    });

    metric('curriculum.updated', 1, { outcome: 'success' });
    metric('curriculum.latency_ms', performance.now() - startedAt);
    return NextResponse.json({ catalog });
  } catch {
    metric('curriculum.updated', 1, { outcome: 'error' });
    return NextResponse.json(
      { error: 'Không thể cập nhật danh mục chương/bài.' },
      { status: 500 }
    );
  }
}
