import { NextResponse, type NextRequest } from 'next/server';
import { verifyIntegrationApiKey } from '@/lib/auth';
import { computeStudentExamTree } from '@/lib/integration-tree';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ externalStudentId: string }> }
) {
  if (!verifyIntegrationApiKey(req)) {
    return NextResponse.json(
      { error: 'Khóa kết nối Integration không hợp lệ.' },
      { status: 401 }
    );
  }

  const { externalStudentId } = await context.params;
  const decodedId = decodeURIComponent(String(externalStudentId || '')).trim();
  if (!decodedId) {
    return NextResponse.json({ error: 'Thiếu mã học sinh nội bộ.' }, { status: 400 });
  }

  const sp = req.nextUrl.searchParams;
  const gradeOverride = (sp.get('grade') || '').trim() || undefined;
  const classOverride = (sp.get('className') || '').trim() || undefined;
  const fullName = (sp.get('fullName') || '').trim() || undefined;

  const treeData = await computeStudentExamTree(decodedId, {
    gradeOverride,
    classOverride,
    fullName,
  });

  return NextResponse.json(treeData);
}
