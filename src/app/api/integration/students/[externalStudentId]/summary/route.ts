import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { computeStudentIntegrationSummary } from '@/lib/integration';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ externalStudentId: string }> }
) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json({ error: 'Khóa kết nối Integration không hợp lệ.' }, { status: 401 });
  }

  const { externalStudentId } = await context.params;
  const decodedId = decodeURIComponent(String(externalStudentId || '')).trim();
  if (!decodedId) {
    return NextResponse.json({ error: 'Thiếu mã học sinh nội bộ.' }, { status: 400 });
  }

  const summary = await computeStudentIntegrationSummary(decodedId);
  return NextResponse.json(summary);
}
