import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { computeStudentExamDetail } from '@/lib/integration-tree';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ externalStudentId: string; examId: string }> }
) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json(
      { error: 'Khóa kết nối Integration không hợp lệ.' },
      { status: 401 }
    );
  }

  const { externalStudentId, examId } = await context.params;
  const decodedId = decodeURIComponent(String(externalStudentId || '')).trim();
  const decodedExamId = decodeURIComponent(String(examId || '')).trim();

  if (!decodedId || !decodedExamId) {
    return NextResponse.json(
      { error: 'Thiếu mã học sinh hoặc mã đề kiểm tra.' },
      { status: 400 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const gradeOverride = (sp.get('grade') || '').trim() || undefined;
  const classOverride = (sp.get('className') || '').trim() || undefined;

  try {
    const detail = await computeStudentExamDetail(decodedId, decodedExamId, {
      gradeOverride,
      classOverride,
    });
    return NextResponse.json(detail);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không tải được chi tiết đề.';
    const status = message.includes('Không tìm thấy') || message.includes('không tồn tại') ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
