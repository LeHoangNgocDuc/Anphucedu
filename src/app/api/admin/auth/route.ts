import { NextResponse, type NextRequest } from 'next/server';
import {
  getConfiguredTeacherCredentials,
  getTeacherSession,
  signToken,
  TEACHER_COOKIE_NAME,
  verifyTeacherPassword,
  type TeacherSession,
} from '@/lib/auth';
import { writeAuditLog } from '@/lib/db';

export async function GET() {
  const session = await getTeacherSession();
  const cfg = getConfiguredTeacherCredentials();
  return NextResponse.json({
    authenticated: Boolean(session),
    username: session?.username || null,
    usingDefaultDevPassword: cfg.usingDefaultDevPassword,
    defaultUsernameHint: cfg.usingDefaultDevPassword ? cfg.username : null,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { username?: string; password?: string };
    const username = (body.username || '').trim();
    const password = body.password || '';

    if (!verifyTeacherPassword(username, password)) {
      return NextResponse.json(
        { error: 'Tên đăng nhập hoặc mật khẩu giáo viên không đúng.' },
        { status: 401 }
      );
    }

    const payload: TeacherSession = {
      role: 'teacher',
      username,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };
    const token = signToken(payload);

    await writeAuditLog({
      action: 'login_admin',
      actorRole: 'teacher',
      actorName: username,
      targetType: 'auth',
      summary: `Giáo viên "${username}" đăng nhập trang quản trị`,
    });

    const isHttps =
      req.nextUrl.protocol === 'https:' ||
      req.headers.get('x-forwarded-proto') === 'https';
    const resp = NextResponse.json({ ok: true, username });
    resp.cookies.set(TEACHER_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });
    return resp;
  } catch {
    return NextResponse.json(
      { error: 'Yêu cầu đăng nhập không hợp lệ.' },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const resp = NextResponse.json({ ok: true });
  resp.cookies.delete(TEACHER_COOKIE_NAME);
  return resp;
}
