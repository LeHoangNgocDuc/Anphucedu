import crypto from 'node:crypto';
import { hashStudentPin } from './auth';
import { getDb } from './db';

export type ScoringPolicy = 'highest' | 'latest' | 'first';

export function normalizeClassCode(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.includes('TS10')) return 'TS10';
  if (clean.includes('TNTHPT')) return 'TNTHPT';
  const m = clean.match(/^K?(\d{1,2})[-_]?([A-Z])/);
  if (m) return `${m[1]}${m[2]}`;
  return clean;
}

export function normalizeStudentCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export async function upsertLinkedStudent(params: {
  externalStudentId: string;
  fullName: string;
  className: string;
  studentCode?: string;
  pin?: string;
}): Promise<{
  id: string;
  externalStudentId: string;
  studentCode: string;
  fullName: string;
  className: string;
  created: boolean;
}> {
  const db = await getDb();
  const extId = String(params.externalStudentId || '').trim();
  if (!extId) {
    throw new Error('Thiếu mã học sinh nội bộ (externalStudentId).');
  }
  const fullName = String(params.fullName || '').trim().replace(/\s+/g, ' ') || extId;
  const className = normalizeClassCode(params.className) || 'CHUA_XEP_LOP';
  const displayCode = String(params.studentCode || extId).trim() || extId;
  const normCode = normalizeStudentCode(displayCode) || normalizeStudentCode(extId);
  const rawPin = String(params.pin || '').trim();
  const validPin = /^\d{4,6}$/.test(rawPin) ? rawPin : '';
  const nowIso = new Date().toISOString();

  const existing = await db.execute({
    sql: `SELECT id, student_code, normalized_code, full_name, class_name
          FROM students
          WHERE external_student_id = ?
          LIMIT 1`,
    args: [extId],
  });

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    const id = String(row.id);
    const curClass = String(row.class_name || '');
    const curNorm = String(row.normalized_code || '');

    let nextNorm = curNorm || normCode;
    if (curClass !== className) {
      const collision = await db.execute({
        sql: `SELECT id FROM students WHERE class_name = ? AND normalized_code = ? AND id != ? LIMIT 1`,
        args: [className, nextNorm, id],
      });
      if (collision.rows.length > 0) {
        nextNorm = normalizeStudentCode(extId);
      }
    }

    if (validPin) {
      const { salt, hash } = hashStudentPin(validPin);
      await db.execute({
        sql: `UPDATE students
              SET full_name = ?, class_name = ?, normalized_code = ?, pin_salt = ?, pin_hash = ?, last_seen_at = ?
              WHERE id = ?`,
        args: [fullName, className, nextNorm, salt, hash, nowIso, id],
      });
    } else {
      await db.execute({
        sql: `UPDATE students
              SET full_name = ?, class_name = ?, normalized_code = ?, last_seen_at = ?
              WHERE id = ?`,
        args: [fullName, className, nextNorm, nowIso, id],
      });
    }

    return {
      id,
      externalStudentId: extId,
      studentCode: String(row.student_code || displayCode),
      fullName,
      className,
      created: false,
    };
  }

  // Fallback check: avoid UNIQUE(class_name, normalized_code) violation if a legacy row matches unlinked code
  let insertNorm = normCode;
  const legacyMatch = await db.execute({
    sql: `SELECT id, external_student_id, student_code FROM students WHERE class_name = ? AND normalized_code = ? LIMIT 1`,
    args: [className, normCode],
  });

  if (legacyMatch.rows.length > 0) {
    const leg = legacyMatch.rows[0];
    if (!leg.external_student_id) {
      const id = String(leg.id);
      if (validPin) {
        const { salt, hash } = hashStudentPin(validPin);
        await db.execute({
          sql: `UPDATE students SET external_student_id = ?, full_name = ?, pin_salt = ?, pin_hash = ?, last_seen_at = ? WHERE id = ?`,
          args: [extId, fullName, salt, hash, nowIso, id],
        });
      } else {
        await db.execute({
          sql: `UPDATE students SET external_student_id = ?, full_name = ?, last_seen_at = ? WHERE id = ?`,
          args: [extId, fullName, nowIso, id],
        });
      }
      return {
        id,
        externalStudentId: extId,
        studentCode: String(leg.student_code || displayCode),
        fullName,
        className,
        created: false,
      };
    }
    insertNorm = normalizeStudentCode(`${extId}_${crypto.randomBytes(2).toString('hex')}`);
  }

  const id = crypto.randomUUID();
  const { salt, hash } = hashStudentPin(validPin || crypto.randomBytes(12).toString('hex'));
  await db.execute({
    sql: `INSERT INTO students
          (id, external_student_id, student_code, normalized_code, full_name, class_name, pin_salt, pin_hash, created_at, last_seen_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, extId, displayCode, insertNorm, fullName, className, salt, hash, nowIso, nowIso],
  });

  return {
    id,
    externalStudentId: extId,
    studentCode: displayCode,
    fullName,
    className,
    created: true,
  };
}

interface RawAttemptResultRow {
  attemptId: string;
  examId: string;
  examCode: string;
  examTitle: string;
  studentId: string;
  versionNumber: number;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string;
  objectiveScore: number;
  essayScore: number;
  totalScore: number;
  maxScore: number;
  scaled10: number;
  gradingStatus: string;
  completedSeconds: number;
}

function toScaled10(total: number, max: number): number {
  const safeMax = max > 0 ? max : 10;
  return Number(((total / safeMax) * 10).toFixed(2));
}

export function pickOfficialAttemptByPolicy(
  attempts: RawAttemptResultRow[],
  policy: ScoringPolicy = 'highest'
): RawAttemptResultRow | null {
  if (!attempts.length) return null;
  if (policy === 'latest') {
    return [...attempts].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
  }
  if (policy === 'first') {
    return [...attempts].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))[0];
  }
  return [...attempts].sort(
    (a, b) => b.scaled10 - a.scaled10 || b.submittedAt.localeCompare(a.submittedAt)
  )[0];
}

export async function computeStudentIntegrationSummary(externalStudentId: string) {
  const db = await getDb();
  const extId = String(externalStudentId || '').trim();
  const nowIso = new Date().toISOString();

  const studentRes = await db.execute({
    sql: `SELECT id, external_student_id, student_code, full_name, class_name
          FROM students
          WHERE external_student_id = ?
          LIMIT 1`,
    args: [extId],
  });

  if (studentRes.rows.length === 0) {
    return {
      linked: false,
      externalStudentId: extId,
      student: null,
      stats: {
        assignedTotal: 0,
        completedAssignedCount: 0,
        pendingAssignedCount: 0,
        overdueCount: 0,
        totalCompletedAttempts: 0,
        progressPercent: null,
        averageScore10: null,
        averageBasis: 'none' as const,
      },
      classRank: {
        rank: null,
        totalRanked: 0,
        insufficientData: true,
        basis: 'none' as const,
      },
      pendingAssigned: [] as unknown[],
      overdueAssigned: [] as unknown[],
      completedAssigned: [] as unknown[],
      completedAttempts: [] as unknown[],
    };
  }

  const stRow = studentRes.rows[0];
  const studentId = String(stRow.id);
  const studentClass = normalizeClassCode(String(stRow.class_name || ''));

  const [assignRes, attemptsRes] = await Promise.all([
    studentClass
      ? db.execute({
          sql: `SELECT ea.id AS assignment_id, ea.exam_id, ea.target_class, ea.due_at, ea.scoring_policy, ea.is_required, ea.note,
                       e.exam_code, e.title, e.grade, e.duration_minutes, e.score_release_mode, e.scores_released
                FROM exam_assignments ea
                JOIN exams e ON e.id = ea.exam_id
                WHERE ea.target_class = ? AND ea.is_active = 1 AND e.status = 'published'
                ORDER BY COALESCE(ea.due_at, '9999-12-31') ASC, ea.created_at DESC`,
          args: [studentClass],
        })
      : Promise.resolve({ rows: [] }),
    db.execute({
      sql: `SELECT a.id AS attempt_id, a.exam_id, a.student_id, a.version_number, a.attempt_number,
                   a.status, a.started_at, a.submitted_at,
                   e.exam_code, e.title AS exam_title, e.score_release_mode, e.scores_released,
                   er.objective_score, er.essay_score, er.total_score, er.max_score, er.grading_status, er.completed_seconds
            FROM exam_attempts a
            JOIN exams e ON e.id = a.exam_id
            LEFT JOIN exam_results er ON er.attempt_id = a.id
            WHERE a.student_id = ?
              AND a.status != 'in_progress'
              AND (e.score_release_mode = 'immediate' OR e.scores_released = 1)
            ORDER BY COALESCE(a.submitted_at, a.started_at) DESC`,
      args: [studentId],
    }),
  ]);

  const releasedAttempts: RawAttemptResultRow[] = attemptsRes.rows.map((r) => {
    const total = Number(r.total_score || 0);
    const max = Number(r.max_score || 10) || 10;
    return {
      attemptId: String(r.attempt_id),
      examId: String(r.exam_id),
      examCode: String(r.exam_code || ''),
      examTitle: String(r.exam_title || ''),
      studentId: String(r.student_id),
      versionNumber: Number(r.version_number || 1),
      attemptNumber: Number(r.attempt_number || 1),
      status: String(r.status),
      startedAt: String(r.started_at),
      submittedAt: String(r.submitted_at || r.started_at),
      objectiveScore: Number(r.objective_score || 0),
      essayScore: Number(r.essay_score || 0),
      totalScore: Number(total.toFixed(2)),
      maxScore: Number(max.toFixed(2)),
      scaled10: toScaled10(total, max),
      gradingStatus: String(r.grading_status || 'auto_graded'),
      completedSeconds: Number(r.completed_seconds || 0),
    };
  });

  const attemptsByExam = new Map<string, RawAttemptResultRow[]>();
  for (const att of releasedAttempts) {
    const arr = attemptsByExam.get(att.examId) || [];
    arr.push(att);
    attemptsByExam.set(att.examId, arr);
  }

  // Also check submitted (even unreleased) attempts so we never mark an already-submitted exam as "Chưa làm / Quá hạn"
  const submittedExamIdsRes = await db.execute({
    sql: `SELECT DISTINCT exam_id FROM exam_attempts WHERE student_id = ? AND status != 'in_progress'`,
    args: [studentId],
  });
  const anySubmittedExamIds = new Set(submittedExamIdsRes.rows.map((r) => String(r.exam_id)));

  const completedAssigned: Array<Record<string, unknown>> = [];
  const pendingAssigned: Array<Record<string, unknown>> = [];
  const overdueAssigned: Array<Record<string, unknown>> = [];
  const policyByAssignedExam = new Map<string, ScoringPolicy>();

  for (const asg of assignRes.rows) {
    const examId = String(asg.exam_id);
    const policyRaw = String(asg.scoring_policy || 'highest');
    const policy: ScoringPolicy =
      policyRaw === 'latest' || policyRaw === 'first' ? policyRaw : 'highest';
    policyByAssignedExam.set(examId, policy);

    const dueAt = asg.due_at ? String(asg.due_at) : null;
    const isRequired = Number(asg.is_required ?? 1) === 1;
    const examAttempts = attemptsByExam.get(examId) || [];

    if (anySubmittedExamIds.has(examId)) {
      const official = pickOfficialAttemptByPolicy(examAttempts, policy);
      completedAssigned.push({
        assignmentId: String(asg.assignment_id),
        examId,
        examCode: String(asg.exam_code),
        title: String(asg.title),
        grade: String(asg.grade || ''),
        dueAt,
        scoringPolicy: policy,
        isRequired,
        attemptCount: examAttempts.length,
        scoreReleased: Boolean(official),
        officialScore10: official ? official.scaled10 : null,
        totalScore: official ? official.totalScore : null,
        maxScore: official ? official.maxScore : null,
        gradingStatus: official ? official.gradingStatus : 'pending_release',
        lastSubmittedAt: official ? official.submittedAt : null,
      });
    } else {
      const isOverdue = Boolean(dueAt && dueAt < nowIso);
      const item = {
        assignmentId: String(asg.assignment_id),
        examId,
        examCode: String(asg.exam_code),
        title: String(asg.title),
        grade: String(asg.grade || ''),
        durationMinutes: Number(asg.duration_minutes || 60),
        dueAt,
        scoringPolicy: policy,
        isRequired,
        isOverdue,
        note: asg.note ? String(asg.note) : null,
      };
      if (isOverdue) {
        overdueAssigned.push(item);
      } else {
        pendingAssigned.push(item);
      }
    }
  }

  const releasedAssignedScores = completedAssigned
    .map((x) => x.officialScore10)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  let averageScore10: number | null = null;
  let averageBasis: 'assigned' | 'practice' | 'none' = 'none';

  if (releasedAssignedScores.length > 0) {
    averageScore10 = Number(
      (
        releasedAssignedScores.reduce((sum, x) => sum + x, 0) /
        releasedAssignedScores.length
      ).toFixed(2)
    );
    averageBasis = 'assigned';
  } else if (attemptsByExam.size > 0) {
    const perExamBest: number[] = [];
    for (const examAtts of attemptsByExam.values()) {
      const best = pickOfficialAttemptByPolicy(examAtts, 'highest');
      if (best) perExamBest.push(best.scaled10);
    }
    if (perExamBest.length > 0) {
      averageScore10 = Number(
        (perExamBest.reduce((sum, x) => sum + x, 0) / perExamBest.length).toFixed(2)
      );
      averageBasis = 'practice';
    }
  }

  // Class Ranking (same class + same assigned exams + competition ranking with ties)
  let classRank: {
    rank: number | null;
    totalRanked: number;
    insufficientData: boolean;
    basis: 'assigned_class' | 'none';
  } = {
    rank: null,
    totalRanked: 0,
    insufficientData: true,
    basis: 'none',
  };

  if (policyByAssignedExam.size > 0 && releasedAssignedScores.length > 0 && studentClass) {
    const assignedExamIds = Array.from(policyByAssignedExam.keys());
    const placeholders = assignedExamIds.map(() => '?').join(',');
    const peerRes = await db.execute({
      sql: `SELECT a.id AS attempt_id, a.student_id, a.exam_id, a.submitted_at, a.started_at,
                   er.total_score, er.max_score, er.grading_status
            FROM exam_attempts a
            JOIN students s ON s.id = a.student_id
            JOIN exams e ON e.id = a.exam_id
            JOIN exam_results er ON er.attempt_id = a.id
            WHERE s.class_name = ?
              AND a.exam_id IN (${placeholders})
              AND a.status != 'in_progress'
              AND (e.score_release_mode = 'immediate' OR e.scores_released = 1)`,
      args: [studentClass, ...assignedExamIds],
    });

    const peerExamMap = new Map<string, Map<string, RawAttemptResultRow[]>>();
    for (const r of peerRes.rows) {
      const sid = String(r.student_id);
      const exId = String(r.exam_id);
      let exMap = peerExamMap.get(sid);
      if (!exMap) {
        exMap = new Map();
        peerExamMap.set(sid, exMap);
      }
      const list = exMap.get(exId) || [];
      const total = Number(r.total_score || 0);
      const max = Number(r.max_score || 10) || 10;
      list.push({
        attemptId: String(r.attempt_id),
        examId: exId,
        examCode: '',
        examTitle: '',
        studentId: sid,
        versionNumber: 1,
        attemptNumber: 1,
        status: 'submitted',
        startedAt: String(r.started_at || ''),
        submittedAt: String(r.submitted_at || r.started_at || ''),
        objectiveScore: 0,
        essayScore: 0,
        totalScore: total,
        maxScore: max,
        scaled10: toScaled10(total, max),
        gradingStatus: String(r.grading_status || 'auto_graded'),
        completedSeconds: 0,
      });
      exMap.set(exId, list);
    }

    const leaderboard: Array<{ studentId: string; avgScore: number }> = [];
    for (const [sid, exMap] of peerExamMap.entries()) {
      const scores: number[] = [];
      for (const [exId, attList] of exMap.entries()) {
        const policy = policyByAssignedExam.get(exId) || 'highest';
        const chosen = pickOfficialAttemptByPolicy(attList, policy);
        if (chosen) scores.push(chosen.scaled10);
      }
      if (scores.length > 0) {
        const avg = Number(
          (scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2)
        );
        leaderboard.push({ studentId: sid, avgScore: avg });
      }
    }

    if (leaderboard.length >= 2) {
      leaderboard.sort((a, b) => b.avgScore - a.avgScore);
      let currentRank = 1;
      let myRank: number | null = null;
      for (let i = 0; i < leaderboard.length; i++) {
        if (i > 0 && leaderboard[i].avgScore < leaderboard[i - 1].avgScore) {
          currentRank = i + 1;
        }
        if (leaderboard[i].studentId === studentId) {
          myRank = currentRank;
          break;
        }
      }
      if (myRank !== null) {
        classRank = {
          rank: myRank,
          totalRanked: leaderboard.length,
          insufficientData: false,
          basis: 'assigned_class',
        };
      }
    } else {
      classRank = {
        rank: null,
        totalRanked: leaderboard.length,
        insufficientData: true,
        basis: 'assigned_class',
      };
    }
  }

  const assignedTotal = assignRes.rows.length;
  const progressPercent =
    assignedTotal > 0
      ? Math.round((completedAssigned.length / assignedTotal) * 100)
      : null;

  return {
    linked: true,
    externalStudentId: extId,
    student: {
      id: studentId,
      studentCode: String(stRow.student_code),
      fullName: String(stRow.full_name),
      className: studentClass,
    },
    stats: {
      assignedTotal,
      completedAssignedCount: completedAssigned.length,
      pendingAssignedCount: pendingAssigned.length,
      overdueCount: overdueAssigned.length,
      totalCompletedAttempts: releasedAttempts.length,
      progressPercent,
      averageScore10,
      averageBasis,
    },
    classRank,
    pendingAssigned,
    overdueAssigned,
    completedAssigned,
    completedAttempts: releasedAttempts.slice(0, 50),
  };
}
