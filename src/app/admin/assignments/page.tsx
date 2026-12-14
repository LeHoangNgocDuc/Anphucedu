'use client';

import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';

interface AssignmentItem {
  id: string;
  examId: string;
  examCode: string;
  examTitle: string;
  grade: string;
  examStatus: string;
  targetClass: string;
  dueAt: string | null;
  scoringPolicy: 'highest' | 'latest' | 'first';
  isRequired: boolean;
  note: string;
  submittedStudents: number;
  classStudents: number;
}

interface PublishedExamOption {
  id: string;
  examCode: string;
  title: string;
  grade: string;
  durationMinutes: number;
}

const POLICY_LABELS: Record<'highest' | 'latest' | 'first', string> = {
  highest: 'Điểm cao nhất',
  latest: 'Lần làm mới nhất',
  first: 'Lần làm đầu tiên',
};

export default function AdminAssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [exams, setExams] = useState<PublishedExamOption[]>([]);
  const [classList, setClassList] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [gradeFilter, setGradeFilter] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState('');
  const [scoringPolicy, setScoringPolicy] = useState<'highest' | 'latest' | 'first'>('highest');
  const [note, setNote] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch('/api/admin/assignments');
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Không tải được dữ liệu giao đề.');
      setAssignments(Array.isArray(data.assignments) ? data.assignments : []);
      const exList = Array.isArray(data.publishedExams) ? data.publishedExams : [];
      setExams(exList);
      setClassList(Array.isArray(data.classList) ? data.classList : []);
      if (exList.length && !selectedExamId) {
        setSelectedExamId(exList[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lỗi tải dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, [selectedExamId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredExams = exams.filter((e) => !gradeFilter || e.grade === gradeFilter);

  const toggleClass = (cls: string) => {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((x) => x !== cls) : [...prev, cls]
    );
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    if (!selectedExamId) {
      setError('Vui lòng chọn một đề đã công bố.');
      return;
    }
    if (!selectedClasses.length) {
      setError('Vui lòng tích chọn ít nhất một lớp.');
      return;
    }
    setSaving(true);
    try {
      const resp = await fetch('/api/admin/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: selectedExamId,
          targetClasses: selectedClasses,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
          scoringPolicy,
          isRequired: true,
          note: note.trim() || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Không thể giao đề.');
      setMessage(`Đã giao đề thành công cho ${data.assignedCount} lớp!`);
      setSelectedClasses([]);
      setNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi giao đề.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, title: string, cls: string) => {
    if (!window.confirm(`Gỡ bài giao "${title}" khỏi lớp ${cls}?`)) return;
    try {
      const resp = await fetch(`/api/admin/assignments?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!resp.ok) throw new Error('Không thể gỡ bài giao.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi xóa.');
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Giao đề chính thức cho từng lớp
              </h1>
              <p className="text-xs text-slate-500">
                Chỉ các đề được giao tại đây mới tính vào mục &ldquo;Bài cần làm / Quá hạn / Tiến độ / Xếp hạng&rdquo; trên Cổng Học sinh &amp; Phụ huynh tại trungtamanphuc.vercel.app.
              </p>
            </div>
          </div>

          {message ? (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          ) : null}

          {error ? (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleAssign} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lọc theo Khối
                </label>
                <select
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Tất cả khối</option>
                  {['6', '7', '8', '9', '10', '11', '12', 'TS10', 'TNTHPT'].map((g) => (
                    <option key={g} value={g}>
                      {g === 'TS10' || g === 'TNTHPT' ? g : `Khối ${g}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chọn đề đã công bố *
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {filteredExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      [K{ex.grade}] {ex.examCode} — {ex.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Chọn lớp nhận đề *
              </label>
              <div className="flex flex-wrap gap-2">
                {classList.map((cls) => {
                  const active = selectedClasses.includes(cls);
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => toggleClass(cls)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {cls}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hạn hoàn thành (tùy chọn)
                </label>
                <input
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quy tắc lấy điểm nhiều lần
                </label>
                <select
                  value={scoringPolicy}
                  onChange={(e) =>
                    setScoringPolicy(e.target.value as 'highest' | 'latest' | 'first')
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="highest">Điểm cao nhất</option>
                  <option value="latest">Lần làm mới nhất</option>
                  <option value="first">Lần làm đầu tiên</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú cho học sinh (tùy chọn)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Ôn tập cuối tuần..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-700 cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Đang giao đề...' : 'Giao đề cho lớp đã chọn'}
              </button>
            </div>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900 mb-3">
            Danh sách đề đang giao ({assignments.length})
          </h2>

          {loading ? (
            <p className="text-sm text-slate-500">Đang tải danh sách giao đề...</p>
          ) : assignments.length === 0 ? (
            <p className="text-sm text-slate-500">
              Chưa có đề nào được giao cho lớp. Hãy chọn đề và lớp ở biểu mẫu phía trên.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <th className="py-2.5 pr-3">Lớp</th>
                    <th className="py-2.5 pr-3">Đề kiểm tra</th>
                    <th className="py-2.5 pr-3">Hạn nộp</th>
                    <th className="py-2.5 pr-3">Tính điểm</th>
                    <th className="py-2.5 pr-3">Đã nộp</th>
                    <th className="py-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assignments.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex rounded-lg bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 border border-teal-200">
                          {a.targetClass}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900">{a.examTitle}</div>
                        <div className="text-xs text-slate-500">
                          {a.examCode} {a.note ? `• ${a.note}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {a.dueAt ? (
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                            {new Date(a.dueAt).toLocaleString('vi-VN')}
                          </span>
                        ) : (
                          'Không giới hạn'
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-700">
                        {POLICY_LABELS[a.scoringPolicy] || 'Điểm cao nhất'}
                      </td>
                      <td className="py-2.5 pr-3 text-xs font-semibold text-slate-800">
                        {a.submittedStudents} / {a.classStudents || '?'} HS
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(a.id, a.examTitle, a.targetClass)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Gỡ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
