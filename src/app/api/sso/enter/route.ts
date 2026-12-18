import { NextResponse, type NextRequest } from 'next/server';
import {
  signToken,
  STUDENT_COOKIE_NAME,
  verifySsoLaunchToken,
  type StudentSession,
} from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  const payload = verifySsoLaunchToken(token);
  if (!payload) {
    return NextResponse.redirect(new URL('/?sso=expired', req.url));
  }

  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT id, external_student_id, student_code, full_name, class_name
          FROM students
          WHERE external_student_id = ?
          LIMIT 1`,
    args: [payload.externalStudentId],
  });

  if (res.rows.length === 0) {
    return NextResponse.redirect(new URL('/?sso=not_found', req.url));
  }

  const st = res.rows[0];
  const sessionPayload: StudentSession = {
    role: 'student',
    studentId: String(st.id),
    studentCode: String(st.student_code || payload.studentCode),
    fullName: String(st.full_name || payload.fullName),
    className: String(st.class_name || payload.className),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };

  const destPath = payload.examId ? `/de/${encodeURIComponent(payload.examId)}` : '/';
  const isHttps =
    req.nextUrl.protocol === 'https:' ||
    req.headers.get('x-forwarded-proto') === 'https';

  const resp = NextResponse.redirect(new URL(destPath, req.url));
  resp.cookies.set(STUDENT_COOKIE_NAME, signToken(sessionPayload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
  return resp;
}
