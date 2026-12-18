import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { upsertLinkedStudent } from '@/lib/integration';

export async function POST(req: NextRequest) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json({ error: 'Khóa kết nối Integration không hợp lệ.' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      students?: Array<{
        externalStudentId?: string;
        fullName?: string;
        className?: string;
        studentCode?: string;
        pin?: string;
      }>;
    };

    const items = Array.isArray(body.students) ? body.students : [];
    if (!items.length) {
      return NextResponse.json({ ok: true, synced: 0, created: 0, updated: 0, errors: [] });
    }

    let created = 0;
    let updated = 0;
    const errors: string[] = [];

    for (const st of items.slice(0, 200)) {
      const externalStudentId = String(st.externalStudentId || '').trim();
      if (!externalStudentId) continue;
      try {
        const res = await upsertLinkedStudent({
          externalStudentId,
          fullName: String(st.fullName || ''),
          className: String(st.className || ''),
          studentCode: st.studentCode ? String(st.studentCode) : externalStudentId,
          pin: st.pin ? String(st.pin) : undefined,
        });
        if (res.created) created++;
        else updated++;
      } catch (e) {
        errors.push(`${externalStudentId}: ${e instanceof Error ? e.message : 'Lỗi đồng bộ'}`);
      }
    }

    return NextResponse.json({
      ok: true,
      synced: created + updated,
      created,
      updated,
      errors: errors.slice(0, 20),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Dữ liệu đồng bộ không hợp lệ.' },
      { status: 400 }
    );
  }
}
