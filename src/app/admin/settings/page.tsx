'use client';

import { CheckCircle2, ClipboardList, FolderSync, Save } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import type { SystemSettings } from '@/lib/types';

interface AuditLogRow {
  id: string;
  action: string;
  actor_role: string;
  actor_name: string;
  summary: string;
  created_at: string;
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [classText, setClassText] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    (async () => {
      const resp = await fetch('/api/admin/settings');
      if (resp.ok) {
        const data = await resp.json();
        setSettings(data.settings);
        setClassText((data.settings?.classList || []).join(', '));
        setAuditLogs(data.auditLogs || []);
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedBanner(false);
    try {
      const parsedClasses = classText
        .split(/[,;\n]+/)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);

      const resp = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...settings,
          classList: parsedClasses.length > 0 ? parsedClasses : settings.classList,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        setSettings(data.settings);
        setSavedBanner(true);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell>
      {!settings ? (
        <div className="p-10 text-center text-slate-500">Đang tải cấu hình hệ thống...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Cấu hình Ngân hàng đề & Quy tắc chấm điểm
              </h1>
              <p className="text-sm text-slate-500">
                Thiết lập mặc định khi nạp đề mới, danh sách lớp chuẩn hóa và quy tắc chấm câu Trả lời ngắn.
              </p>
            </div>

            {savedBanner ? (
              <div
                role="status"
                className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-950 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Đã lưu cấu hình thành công!
              </div>
            ) : null}

            <form
              onSubmit={handleSave}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5"
            >
              <div className="space-y-3">
                <h2 className="text-base font-bold text-slate-900">1. Chế độ nạp & công khai đề</h2>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!settings.defaultEnableEssay}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultEnableEssay: !e.target.checked })
                    }
                    className="mt-1 w-4 h-4 accent-teal-600"
                  />
                  <div className="text-sm">
                    <div className="font-semibold text-slate-900">
                      Mặc định chỉ mở thi 3 phần Trắc nghiệm (ABCD, Đúng/Sai, Trả lời ngắn)
                    </div>
                    <p className="text-xs text-slate-500">
                      Giúp chấm điểm tự động 100% ngay khi học sinh nộp bài. Giáo viên vẫn có thể bật thêm Phần Tự luận riêng cho từng đề nếu muốn.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoPublishOnCleanImport}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        autoPublishOnCleanImport: e.target.checked,
                      })
                    }
                    className="mt-1 w-4 h-4 accent-teal-600"
                  />
                  <div className="text-sm">
                    <div className="font-semibold text-slate-900">
                      Tự công khai đề ngay sau khi nhập thành công
                    </div>
                    <p className="text-xs text-slate-500">
                      Nếu tắt, đề mới nhập sẽ ở trạng thái <strong>Bản nháp</strong> để giáo viên xem trước rồi bấm Công khai. (Đề có cảnh báo thiếu hình/đáp án luôn vào <strong>Cần kiểm tra</strong>).
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.defaultAllowRetake}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultAllowRetake: e.target.checked })
                    }
                    className="mt-1 w-4 h-4 accent-teal-600"
                  />
                  <div className="text-sm font-semibold text-slate-900">
                    Mặc định cho phép học sinh làm lại đề để tự ôn luyện
                  </div>
                </label>

                <div>
                  <label
                    htmlFor="score-mode"
                    className="block text-sm font-semibold text-slate-800 mb-1"
                  >
                    Chế độ công bố điểm mặc định
                  </label>
                  <select
                    id="score-mode"
                    value={settings.defaultScoreReleaseMode}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        defaultScoreReleaseMode: e.target
                          .value as SystemSettings['defaultScoreReleaseMode'],
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                  >
                    <option value="immediate">Công bố điểm & lời giải ngay sau khi nộp</option>
                    <option value="after_teacher_release">
                      Giữ kín điểm cho tới khi giáo viên bấm cho phép xem
                    </option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-4">
                <h2 className="text-base font-bold text-slate-900">
                  2. Quy tắc chuẩn hóa Câu trả lời ngắn môn Toán
                </h2>
                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.shortAnswerRules.trimWhitespace}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        shortAnswerRules: {
                          ...settings.shortAnswerRules,
                          trimWhitespace: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>Tự động bỏ khoảng trắng thừa ở đầu/cuối và giữa các nhóm chữ số</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.shortAnswerRules.commaDotEquivalent}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        shortAnswerRules: {
                          ...settings.shortAnswerRules,
                          commaDotEquivalent: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>
                    Chấp nhận cả dấu phẩy thập phân (<code>0,8</code>) lẫn dấu chấm (
                    <code>0.8</code>)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.shortAnswerRules.allowFractionEquivalent}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        shortAnswerRules: {
                          ...settings.shortAnswerRules,
                          allowFractionEquivalent: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>
                    Coi phân số tối giản tương đương số thập phân hữu hạn (VD:{' '}
                    <code>4/5</code> và <code>0,8</code>)
                  </span>
                </label>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-4">
                <label
                  htmlFor="class-list"
                  className="block text-base font-bold text-slate-900"
                >
                  3. Danh sách Lớp học sinh chọn khi vào làm bài
                </label>
                <p className="text-xs text-slate-500">
                  Nhập các lớp cách nhau bởi dấu phẩy để tạo menu chọn sẵn, giúp học sinh không gõ sai tên lớp.
                </p>
                <textarea
                  id="class-list"
                  rows={3}
                  value={classText}
                  onChange={(e) => setClassText(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Đang lưu...' : 'Lưu toàn bộ cấu hình'}
              </button>
            </form>

            {/* Desktop Folder Sync Guide Card */}
            <section className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5 space-y-2 text-xs sm:text-sm text-teal-950">
              <h2 className="font-bold text-base flex items-center gap-2">
                <FolderSync className="w-5 h-5 text-teal-700" />
                Đồng bộ tự động từ thư mục máy tính giáo viên lên Vercel
              </h2>
              <p>
                Khi website chạy trên đám mây (Vercel), thầy chỉ cần nhấp đúp tệp{' '}
                <code>sync_folder.cmd</code> trong thư mục dự án trên máy tính:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-xs text-teal-900">
                <li>
                  Lần đầu tiên chương trình hỏi chọn thư mục theo dõi (mặc định{' '}
                  <code>NGAN_HANG_DE/CHO_NHAP</code>), địa chỉ website Vercel và mã{' '}
                  <code>FOLDER_SYNC_TOKEN</code>.
                </li>
                <li>
                  Mỗi khi thầy thả file <code>.docx</code> mới vào thư mục, chương trình chờ Word lưu xong hoàn toàn rồi tự gửi lên Ngân hàng đề, ghi báo cáo vào{' '}
                  <code>DA_NHAP</code> hoặc <code>LOI_CAN_XU_LY</code> và <strong>tuyệt đối không xóa file gốc</strong>.
                </li>
              </ul>
            </section>
          </div>

          {/* Right Column: Audit Logs */}
          <div className="lg:col-span-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-teal-600" />
                Nhật ký thao tác quan trọng
              </h2>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có nhật ký thao tác.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto pr-1">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 space-y-0.5 text-xs">
                      <div className="font-semibold text-slate-900">{log.summary}</div>
                      <div className="text-slate-500">
                        {log.actor_name} ({log.actor_role}) •{' '}
                        {new Date(log.created_at).toLocaleString('vi-VN')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
