import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { getTeacherSession } from '@/lib/auth';
import {
  getDb,
  getSystemSettings,
  updateSystemSettings,
  writeAuditLog,
} from '@/lib/db';
import type { SystemSettings } from '@/lib/types';

async function inspectLocalFolders() {
  if (process.env.VERCEL) {
    return {
      isCloudServerless: true,
      inboxPath: 'NGAN_HANG_DE/CHO_NHAP (Đồng bộ từ máy giáo viên qua tools/sync_folder.py)',
      inboxFiles: [] as string[],
      sampleFolderFiles: [] as string[],
    };
  }

  const rootDir = path.resolve(
    process.cwd(),
    process.env.LOCAL_IMPORT_ROOT || './NGAN_HANG_DE'
  );
  const inboxDir = path.join(rootDir, 'CHO_NHAP');
  const sampleDir = path.resolve(process.cwd(), 'Mau de');

  const listDocx = async (dir: string): Promise<string[]> => {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      return entries
        .filter(
          (e) =>
            e.isFile() &&
            e.name.toLowerCase().endsWith('.docx') &&
            !e.name.startsWith('~$')
        )
        .map((e) => e.name);
    } catch {
      return [];
    }
  };

  const [inboxFiles, sampleFolderFiles] = await Promise.all([
    listDocx(inboxDir),
    listDocx(sampleDir),
  ]);

  return {
    isCloudServerless: false,
    inboxPath: inboxDir,
    inboxFiles,
    sampleFolderFiles,
  };
}

export async function GET() {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const [settings, localFolders, db] = await Promise.all([
    getSystemSettings(),
    inspectLocalFolders(),
    getDb(),
  ]);

  const logsRes = await db.execute({
    sql: `SELECT id, action, actor_role, actor_name, target_type, target_id, summary, created_at
          FROM audit_logs
          ORDER BY created_at DESC
          LIMIT 30`,
    args: [],
  });

  return NextResponse.json({
    settings,
    localFolders,
    auditLogs: logsRes.rows,
  });
}

export async function PUT(req: NextRequest) {
  const teacher = await getTeacherSession();
  if (!teacher) {
    return NextResponse.json({ error: 'Chưa đăng nhập quyền giáo viên.' }, { status: 401 });
  }

  const body = (await req.json()) as Partial<SystemSettings>;
  const updated = await updateSystemSettings(body);

  await writeAuditLog({
    action: 'update_settings',
    actorRole: 'teacher',
    actorName: teacher.username,
    targetType: 'settings',
    summary: 'Cập nhật cấu hình hệ thống Ngân hàng đề',
    details: body as Record<string, unknown>,
  });

  return NextResponse.json({ settings: updated });
}
