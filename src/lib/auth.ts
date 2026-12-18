import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

export const TEACHER_COOKIE_NAME = 'nhd_teacher_session';
export const STUDENT_COOKIE_NAME = 'nhd_student_session';

export interface TeacherSession {
  role: 'teacher';
  username: string;
  exp: number;
}

export interface StudentSession {
  role: 'student';
  studentId: string;
  studentCode: string;
  fullName: string;
  className: string;
  exp: number;
}

function getAuthSecret(): string {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret !== 'CHANGE_ME_RANDOM_32_CHARS_MINIMUM_SECRET_KEY') {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production' && process.env.VERCEL) {
    throw new Error('Missing AUTH_SECRET environment variable in production.');
  }
  return 'local-dev-only-secret-ngan-hang-de-toan-2026-do-not-use-in-prod';
}

export function getConfiguredTeacherCredentials(): {
  username: string;
  password: string;
  usingDefaultDevPassword: boolean;
} {
  const username = process.env.ADMIN_USERNAME?.trim() || 'giaovien';
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass && envPass !== 'CHANGE_ME_STRONG_PASSWORD') {
    return { username, password: envPass, usingDefaultDevPassword: false };
  }
  if (process.env.NODE_ENV === 'production' && process.env.VERCEL) {
    return { username, password: '', usingDefaultDevPassword: false };
  }
  return { username, password: 'GiaoVien@2026', usingDefaultDevPassword: true };
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyTeacherPassword(username: string, password: string): boolean {
  const configured = getConfiguredTeacherCredentials();
  if (!configured.password) return false;
  return (
    safeCompareStrings(username.trim(), configured.username) &&
    safeCompareStrings(password, configured.password)
  );
}

export function signToken<T extends object>(payload: T): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken<T extends { exp: number }>(token: string | undefined | null): T | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.', 2);
  if (!data || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getAuthSecret())
    .update(data)
    .digest('base64url');
  if (!safeCompareStrings(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getTeacherSession(): Promise<TeacherSession | null> {
  const jar = await cookies();
  const raw = jar.get(TEACHER_COOKIE_NAME)?.value;
  const session = verifyToken<TeacherSession>(raw);
  if (!session || session.role !== 'teacher') return null;
  return session;
}

export function verifySyncTokenFromRequest(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice('Bearer '.length).trim();
  const configured = process.env.FOLDER_SYNC_TOKEN?.trim();
  if (configured && configured !== 'CHANGE_ME_TEACHER_DESKTOP_SYNC_TOKEN') {
    return safeCompareStrings(provided, configured);
  }
  if (!process.env.VERCEL) {
    return safeCompareStrings(provided, 'local-sync-token-2026');
  }
  return false;
}

export async function requireTeacherOrSyncAgent(
  req: NextRequest
): Promise<{ authorized: true; actorRole: 'teacher' | 'sync_agent'; actorName: string } | { authorized: false }> {
  if (verifySyncTokenFromRequest(req)) {
    return { authorized: true, actorRole: 'sync_agent', actorName: 'Chương trình đồng bộ thư mục' };
  }
  const teacher = await getTeacherSession();
  if (teacher) {
    return { authorized: true, actorRole: 'teacher', actorName: teacher.username };
  }
  return { authorized: false };
}

export async function getStudentSession(): Promise<StudentSession | null> {
  const jar = await cookies();
  const raw = jar.get(STUDENT_COOKIE_NAME)?.value;
  const session = verifyToken<StudentSession>(raw);
  if (!session || session.role !== 'student') return null;
  return session;
}

export function hashStudentPin(pin: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin.trim(), usedSalt, 32).toString('hex');
  return { salt: usedSalt, hash };
}

export function verifyStudentPin(pin: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashStudentPin(pin, salt);
  return safeCompareStrings(hash, expectedHash);
}

export interface SsoLaunchPayload {
  kind: 'student_sso';
  externalStudentId: string;
  studentCode: string;
  fullName: string;
  className: string;
  examId?: string | null;
  exp: number;
}

export function verifyIntegrationApiKey(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';
  const altHeader = (req.headers.get('x-integration-key') || '').trim();
  const provided = bearer || altHeader;
  if (!provided) return false;

  const configured =
    process.env.INTEGRATION_API_KEY?.trim() ||
    process.env.FOLDER_SYNC_TOKEN?.trim() ||
    '';
  if (
    configured &&
    configured !== 'CHANGE_ME_INTEGRATION_SECRET_KEY' &&
    configured !== 'CHANGE_ME_TEACHER_DESKTOP_SYNC_TOKEN'
  ) {
    return safeCompareStrings(provided, configured);
  }
  if (!process.env.VERCEL) {
    return safeCompareStrings(provided, 'local-integration-key-2026');
  }
  return false;
}

export function signSsoLaunchToken(payload: SsoLaunchPayload): string {
  return signToken(payload);
}

export function verifySsoLaunchToken(token: string | undefined | null): SsoLaunchPayload | null {
  const parsed = verifyToken<SsoLaunchPayload>(token);
  if (!parsed || parsed.kind !== 'student_sso' || !parsed.externalStudentId) return null;
  return parsed;
}
