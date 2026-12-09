import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  hashStudentPin,
  signToken,
  STUDENT_COOKIE_NAME,
  verifyStudentPin,
  type StudentSession,
} from '@/lib/auth';
import { getDb } from '@/lib/db';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: examId } = await context.params;
  const body = (await req.json()) as {
    studentCode?: string;
    fullName?: string;
    className?: string;
    pin?: string;
  };

  const rawCode = (body.studentCode || '').trim();
  const normalizedCode = rawCode.toUpperCase().replace(/\s+/g, '');
  const fullName = (body.fullName || '').trim().replace(/\s+/g, ' ');
  const className = (body.className || '').trim().toUpperCase();
  const pin = (body.pin || '').trim();

  if (!normalizedCode || normalizedCode.length < 2) {
    return NextResponse.json(
      { error: 'Vui lòng nhập Mã học sinh (ít nhất 2 ký tự, ví dụ: HS01).' },
      { status: 400 }
    );
  }
  if (!fullName || fullName.length < 2) {
    return NextResponse.json(
      { error: 'Vui lòng nhập đầy đủ Họ và tên học sinh.' },
      { status: 400 }
    );
  }
  if (!className) {
    return NextResponse.json(
      { error: 'Vui lòng chọn Lớp của em.' },
      { status: 400 }
    );
  }
  if (!/^\d{4,6}$/.test(pin)) {
    return NextResponse.json(
      {
        error:
          'Vui lòng nhập Mã PIN bảo mật cá nhân gồm 4 đến 6 chữ số (dùng để bảo vệ bài làm của riêng em, tránh bạn khác nhập trùng mã học sinh).',
      },
      { status: 400 }
    );
  }

  const db = await getDb();
  const examRes = await db.execute({
    sql: `SELECT * FROM exams WHERE id = ? AND status = 'published' LIMIT 1`,
    args: [examId],
  });

  if (examRes.rows.length === 0) {
    return NextResponse.json(
      { error: 'Đề này hiện chưa mở cho học sinh làm bài.' },
      { status: 404 }
    );
  }

  const exam = examRes.rows[0];
  const now = new Date();
  const nowIso = now.toISOString();

  if (exam.open_at && String(exam.open_at) > nowIso) {
    return NextResponse.json(
      { error: 'Đề kiểm tra này chưa tới thời gian mở.' },
      { status: 403 }
    );
  }
  if (exam.close_at && String(exam.close_at) < nowIso) {
    return NextResponse.json(
      { error: 'Đề kiểm tra này đã hết thời gian nhận bài.' },
      { status: 403 }
    );
  }

  // Verify or create student profile with anti-duplicate / anti-impersonation PIN protection (Section 10)
  const existingStudentRes = await db.execute({
    sql: `SELECT * FROM students WHERE class_name = ? AND normalized_code = ? LIMIT 1`,
    args: [className, normalizedCode],
  });

  let studentId: string;
  let canonicalName: string;

  if (existingStudentRes.rows.length > 0) {
    const st = existingStudentRes.rows[0];
    const pinOk = verifyStudentPin(pin, String(st.pin_salt), String(st.pin_hash));
    if (!pinOk) {
      return NextResponse.json(
        {
          error: `Mã học sinh "${rawCode}" ở lớp ${className} đã được đăng ký trước đó. Mã PIN không khớp — vui lòng nhập đúng mã PIN cá nhân của em hoặc kiểm tra lại Mã học sinh tránh trùng với bạn khác.`,
        },
        { status: 403 }
      );
    }
    studentId = String(st.id);
    canonicalName = String(st.full_name);
    await db.execute({
      sql: `UPDATE students SET last_seen_at = ? WHERE id = ?`,
      args: [nowIso, studentId],
    });
  } else {
    studentId = crypto.randomUUID();
    canonicalName = fullName;
    const { salt, hash } = hashStudentPin(pin);
    await db.execute({
      sql: `INSERT INTO students
            (id, student_code, normalized_code, full_name, class_name, pin_salt, pin_hash, created_at, last_seen_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        studentId,
        rawCode,
        normalizedCode,
        fullName,
        className,
        salt,
        hash,
        nowIso,
        nowIso,
      ],
    });
  }

  // Check existing attempts for this student & exam
  const attemptsRes = await db.execute({
    sql: `SELECT * FROM exam_attempts
          WHERE student_id = ? AND exam_id = ?
          ORDER BY started_at DESC`,
    args: [studentId, examId],
  });

  const inProgress = attemptsRes.rows.find((a) => String(a.status) === 'in_progress');
  let attemptId: string;

  if (inProgress) {
    attemptId = String(inProgress.id);
  } else {
    const completedCount = attemptsRes.rows.length;
    if (completedCount > 0 && Number(exam.allow_retake) === 0) {
      return NextResponse.json(
        {
          error:
            'Giáo viên cấu hình đề này chỉ được phép làm 1 lần. Em đã nộp bài đề này trước đó.',
          lastAttemptId: String(attemptsRes.rows[0].id),
        },
        { status: 403 }
      );
    }

    attemptId = crypto.randomUUID();
    const durationMins = Number(exam.duration_minutes || 60);
    const expiresIso = new Date(now.getTime() + durationMins * 60 * 1000).toISOString();
    const pinnedVersionId = String(exam.current_version_id);
    const pinnedVersionNumber = Number(exam.active_version_number || 1);

    await db.execute({
      sql: `INSERT INTO exam_attempts
            (id, student_id, student_code, student_name, class_name, exam_id, exam_version_id, version_number, attempt_number, status, started_at, expires_at, duration_seconds, last_saved_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?, 0, ?)`,
      args: [
        attemptId,
        studentId,
        rawCode,
        canonicalName,
        className,
        examId,
        pinnedVersionId,
        pinnedVersionNumber,
        completedCount + 1,
        nowIso,
        expiresIso,
        nowIso,
      ],
    });
  }

  const sessionPayload: StudentSession = {
    role: 'student',
    studentId,
    studentCode: rawCode,
    fullName: canonicalName,
    className,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };

  const isHttps =
    req.nextUrl.protocol === 'https:' ||
    req.headers.get('x-forwarded-proto') === 'https';
  const resp = NextResponse.json({
    ok: true,
    attemptId,
    studentName: canonicalName,
    className,
  });
  resp.cookies.set(STUDENT_COOKIE_NAME, signToken(sessionPayload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });

  return resp;
}
