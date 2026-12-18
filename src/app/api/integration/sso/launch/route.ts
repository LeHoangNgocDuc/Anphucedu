import { NextResponse, type NextRequest } from 'next/server';
import { signSsoLaunchToken, verifyIntegrationApiKey } from '@/lib/auth';
import { upsertLinkedStudent } from '@/lib/integration';

export async function POST(req: NextRequest) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json({ error: 'Khóa kết nối Integration không hợp lệ.' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      externalStudentId?: string;
      fullName?: string;
      className?: string;
      studentCode?: string;
      pin?: string;
      examId?: string;
    };

    const externalStudentId = String(body.externalStudentId || '').trim();
    if (!externalStudentId) {
      return NextResponse.json({ error: 'Thiếu mã học sinh nội bộ.' }, { status: 400 });
    }

    const linked = await upsertLinkedStudent({
      externalStudentId,
      fullName: String(body.fullName || ''),
      className: String(body.className || ''),
      studentCode: body.studentCode ? String(body.studentCode) : externalStudentId,
      pin: body.pin ? String(body.pin) : undefined,
    });

    const exp = Date.now() + 10 * 60 * 1000;
    const examId = body.examId ? String(body.examId).trim() : null;
    const token = signSsoLaunchToken({
      kind: 'student_sso',
      externalStudentId: linked.externalStudentId,
      studentCode: linked.studentCode,
      fullName: linked.fullName,
      className: linked.className,
      examId,
      exp,
    });

    const launchPath = `/api/sso/enter?token=${encodeURIComponent(token)}`;
    const origin = req.nextUrl.origin;

    return NextResponse.json({
      ok: true,
      launchPath,
      launchUrl: `${origin}${launchPath}`,
      expiresAt: new Date(exp).toISOString(),
      student: linked,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Không thể tạo liên kết đăng nhập học sinh.' },
      { status: 400 }
    );
  }
}
