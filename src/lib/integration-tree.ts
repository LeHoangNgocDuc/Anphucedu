import {
  getCatalogVersion,
  getCurriculumCatalog,
  getDb,
} from './db';
import {
  normalizeClassCode,
  pickOfficialAttemptByPolicy,
  upsertLinkedStudent,
  type ScoringPolicy,
} from './integration';
import {
  PERIODIC_TERM_LABELS,
  formatGradeLabel,
  type ContentCategory,
  type PeriodicTerm,
} from './types';

export type ExamItemStatusCode =
  | 'exempt'
  | 'done'
  | 'pending_release'
  | 'in_progress'
  | 'locked'
  | 'overdue'
  | 'not_started'
  | 'practice';

export type RankTierCode = 'top5' | 'top10' | 'top20' | 'outside_top20';

export interface RankSummary {
  rank: number | null;
  totalEligible: number;
  tier: RankTierCode | null;
  tierLabel: string | null;
  displayRank: string;
  tentative: boolean;
  smallGroup: boolean;
  insufficientData: boolean;
  message: string;
  groupAverage10?: number | null;
  groupMax10?: number | null;
  updatedAt: string;
  basis?: string;
}

export interface TreeExamItem {
  examId: string;
  examCode: string;
  title: string;
  grade: string;
  contentCategory: ContentCategory;
  periodicTerm: PeriodicTerm | null;
  chapterName: string | null;
  lessonName: string | null;
  semester: string;
  durationMinutes: number;
  allowRetake: boolean;
  scoreReleased: boolean;
  uploadedAt: string;
  uploadRound: number;
  nodeUploadRound: number;
  questionCount: number;
  maxScore: number;
  isAssigned: boolean;
  isRequired: boolean;
  isPinned: boolean;
  isExempt: boolean;
  isLocked: boolean;
  dueAt: string | null;
  isDueSoon: boolean;
  isOverdue: boolean;
  scoringPolicy: ScoringPolicy;
  attemptCount: number;
  hasInProgress: boolean;
  officialScore10: number | null;
  totalScore: number | null;
  latestSubmittedAt: string | null;
  statusCode: ExamItemStatusCode;
  statusLabel: string;
  statusBadges: string[];
  classRank?: RankSummary | null;
  gradeRank?: RankSummary | null;
}

export interface RecommendedExamItem extends TreeExamItem {
  priority: number;
  reason: string;
  actionLabel: string;
}

export function normalizeGradeCode(rawGrade: string | null | undefined, className?: string): string {
  const g = String(rawGrade || '').trim().toUpperCase();
  if (g === 'TNTHPTQG' || g === 'TNTHPT') return 'TNTHPT';
  if (g === 'TS10') return 'TS10';
  if (/^\d{1,2}$/.test(g)) return g;
  const gm = g.match(/^(?:K|KHOI|L|LOP)?(\d{1,2})$/);
  if (gm) return gm[1];

  const cls = normalizeClassCode(className || '');
  if (cls === 'TS10') return 'TS10';
  if (cls === 'TNTHPT' || cls === 'TNTHPTQG') return 'TNTHPT';
  const cm = cls.match(/^(\d{1,2})/);
  if (cm) return cm[1];
  return g || '';
}

export function extractGradeFromClassName(className: string, fallbackGrade?: string): string {
  const fromFallback = normalizeGradeCode(fallbackGrade, className);
  if (fromFallback) return fromFallback;
  return normalizeGradeCode('', className);
}

export function getAllowedGradesForStudent(primaryGrade: string): string[] {
  const g = normalizeGradeCode(primaryGrade);
  if (g === '9') return ['9', 'TS10'];
  if (g === '12') return ['12', 'TNTHPT'];
  return g ? [g] : [];
}

function isPeerInExamGradeCohort(
  peerGrade: string,
  examGrade: string,
  myPrimaryGrade: string
): boolean {
  if (examGrade === 'TS10') return peerGrade === '9' || peerGrade === 'TS10';
  if (examGrade === 'TNTHPT') return peerGrade === '12' || peerGrade === 'TNTHPT';
  const target = examGrade || myPrimaryGrade;
  if (target === '9') return peerGrade === '9' || peerGrade === 'TS10';
  if (target === '12') return peerGrade === '12' || peerGrade === 'TNTHPT';
  return peerGrade === target;
}

function toScaled10(total: number, max: number): number {
  const safeMax = max > 0 ? max : 10;
  return Number(((total / safeMax) * 10).toFixed(2));
}

function formatScoreVn(score10: number): string {
  return score10.toFixed(1).replace('.', ',');
}

export function classifyRankTier(
  rank: number,
  totalEligible: number
): {
  tier: RankTierCode;
  tierLabel: string | null;
  smallGroup: boolean;
  tentative: boolean;
} {
  let tier: RankTierCode = 'outside_top20';
  if (rank <= 5) tier = 'top5';
  else if (rank <= 10) tier = 'top10';
  else if (rank <= 20) tier = 'top20';

  const smallGroup = totalEligible < 20;
  const tentative = totalEligible >= 2 && totalEligible < 5;

  // Avoid meaningless tier badges when the group has too few participants
  // while keeping exact Top 5 / Top 10 / Top 20 / Ngoài Top 20 whenever meaningful.
  let tierLabel: string | null = null;
  if (rank >= 21) {
    tierLabel = 'Ngoài Top 20';
  } else if (!smallGroup) {
    tierLabel =
      tier === 'top5' ? 'Top 5' : tier === 'top10' ? 'Top 10' : tier === 'top20' ? 'Top 20' : 'Ngoài Top 20';
  } else {
    // Group size < 20: only assign Top 5 if >5 students exist, Top 10 if >10 students exist
    if (rank <= 5 && totalEligible >= 6) tierLabel = 'Top 5';
    else if (rank <= 10 && totalEligible >= 11) tierLabel = 'Top 10';
  }

  return { tier, tierLabel, smallGroup, tentative };
}

export function computeCompetitionRank(
  entries: Array<{ studentId: string; score: number }>,
  myStudentId: string,
  nowIso: string,
  options?: { basis?: string }
): RankSummary {
  if (entries.length < 2) {
    return {
      rank: null,
      totalEligible: entries.length,
      tier: null,
      tierLabel: null,
      displayRank: '',
      tentative: false,
      smallGroup: true,
      insufficientData: true,
      message: 'Chưa đủ dữ liệu xếp hạng.',
      updatedAt: nowIso,
      basis: options?.basis,
    };
  }

  const sorted = [...entries].sort((a, b) => b.score - a.score);
  let currentRank = 1;
  let myRank: number | null = null;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].score < sorted[i - 1].score) {
      currentRank = i + 1;
    }
    if (sorted[i].studentId === myStudentId) {
      myRank = currentRank;
      break;
    }
  }

  if (myRank === null) {
    return {
      rank: null,
      totalEligible: sorted.length,
      tier: null,
      tierLabel: null,
      displayRank: '',
      tentative: false,
      smallGroup: sorted.length < 20,
      insufficientData: true,
      message: 'Chưa có kết quả đủ điều kiện xếp hạng.',
      updatedAt: nowIso,
      basis: options?.basis,
    };
  }

  const cls = classifyRankTier(myRank, sorted.length);
  const scores = sorted.map((e) => e.score);
  const groupAverage10 = Number(
    (scores.reduce((sum, x) => sum + x, 0) / scores.length).toFixed(2)
  );
  const groupMax10 = Number(Math.max(...scores).toFixed(2));
  const suffix = cls.tentative ? ' (Tạm tính)' : '';
  const tierPart = cls.tierLabel ? ` · ${cls.tierLabel}` : '';

  return {
    rank: myRank,
    totalEligible: sorted.length,
    tier: cls.tier,
    tierLabel: cls.tierLabel,
    displayRank: `${myRank}/${sorted.length}`,
    tentative: cls.tentative,
    smallGroup: cls.smallGroup,
    insufficientData: false,
    message: `Hạng ${myRank}/${sorted.length}${tierPart}${suffix}`,
    groupAverage10,
    groupMax10,
    updatedAt: nowIso,
    basis: options?.basis,
  };
}

function normalizeTextLoose(v: string | null | undefined): string {
  return String(v || '').trim().toLowerCase();
}

export async function computeStudentExamTree(
  externalStudentId: string,
  options?: {
    gradeOverride?: string;
    classOverride?: string;
    fullName?: string;
    pin?: string;
  }
) {
  const db = await getDb();
  const extId = String(externalStudentId || '').trim();
  if (!extId) {
    throw new Error('Thiếu mã học sinh nội bộ (externalStudentId).');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const dueSoonCutoffIso = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();

  let studentRes = await db.execute({
    sql: `SELECT id, external_student_id, student_code, full_name, class_name
          FROM students
          WHERE external_student_id = ?
          LIMIT 1`,
    args: [extId],
  });

  const overrideClass = options?.classOverride ? normalizeClassCode(options.classOverride) : '';
  const overrideGrade = options?.gradeOverride
    ? normalizeGradeCode(options.gradeOverride, overrideClass)
    : '';

  if (studentRes.rows.length === 0 && (options?.fullName || overrideClass)) {
    await upsertLinkedStudent({
      externalStudentId: extId,
      fullName: options?.fullName || extId,
      className: overrideClass || (overrideGrade ? `${overrideGrade}A` : 'CHUA_XEP_LOP'),
      studentCode: extId,
      pin: options?.pin,
    });
    studentRes = await db.execute({
      sql: `SELECT id, external_student_id, student_code, full_name, class_name
            FROM students
            WHERE external_student_id = ?
            LIMIT 1`,
      args: [extId],
    });
  }

  if (studentRes.rows.length === 0) {
    const catalogVersion = await getCatalogVersion();
    return {
      linked: false,
      externalStudentId: extId,
      catalogVersion,
      updatedAt: nowIso,
      student: null,
      dashboard: null,
      overallClassRank: null,
      overallGradeRank: null,
      recommendedExams: [],
      allCompleted: false,
      autoExpandNodeKey: null,
      tree: {
        grade: overrideGrade || '',
        gradeLabel: '',
        displayTitle: '',
        regular: [],
        periodic: [],
        specialTracks: [],
        unclassified: [],
      },
      chapterStats: [],
      scoreTimeline: [],
      highlights: { recentExams: [], bestExams: [], reviewNeededExams: [] },
      otherGradeHistory: [],
    };
  }

  const stRow = studentRes.rows[0];
  const studentId = String(stRow.id);
  const currentDbClass = normalizeClassCode(String(stRow.class_name || ''));
  const authoritativeClass = overrideClass || currentDbClass;

  // Keep Turso class_name synced with Google Sheets (single source of truth) while preserving students.id!
  if (overrideClass && overrideClass !== currentDbClass) {
    await upsertLinkedStudent({
      externalStudentId: extId,
      fullName: options?.fullName || String(stRow.full_name || extId),
      className: overrideClass,
      studentCode: String(stRow.student_code || extId),
      pin: options?.pin,
    });
  }

  const authoritativeGrade = extractGradeFromClassName(authoritativeClass, overrideGrade);
  const allowedGrades = getAllowedGradesForStudent(authoritativeGrade);
  const allowedGradeSet = new Set(allowedGrades);
  const assignTargets = Array.from(
    new Set([
      ...(authoritativeClass ? [authoritativeClass] : []),
      ...(authoritativeGrade === '9' ? ['TS10'] : []),
      ...(authoritativeGrade === '12' ? ['TNTHPT'] : []),
    ])
  );

  const [catalogVersion, catalog, allPublishedRes, assignRes, exemptRes, myAttemptsRes] =
    await Promise.all([
      getCatalogVersion(),
      getCurriculumCatalog(),
      db.execute({
        sql: `SELECT
                e.id, e.exam_code, e.title, e.grade, e.content_category, e.periodic_term,
                e.chapter_name, e.lesson_name, e.semester, e.topic, e.duration_minutes,
                e.allow_retake, e.enable_essay, e.score_release_mode, e.scores_released,
                e.open_at, e.close_at, e.created_at, e.updated_at,
                ev.total_points AS version_total_points,
                COALESCE(
                  (SELECT ij.batch_id FROM import_jobs ij
                   WHERE ij.exam_version_id = e.current_version_id AND ij.batch_id IS NOT NULL
                   ORDER BY ij.created_at DESC LIMIT 1),
                  (SELECT ij.batch_id FROM import_jobs ij
                   WHERE ij.exam_id = e.id AND ij.batch_id IS NOT NULL
                   ORDER BY ij.created_at ASC LIMIT 1)
                ) AS upload_batch_id,
                COALESCE(
                  (SELECT ib.created_at FROM import_batches ib
                   JOIN import_jobs ij ON ij.batch_id = ib.id
                   WHERE ij.exam_version_id = e.current_version_id
                   ORDER BY ij.created_at DESC LIMIT 1),
                  (SELECT ib.created_at FROM import_batches ib
                   JOIN import_jobs ij ON ij.batch_id = ib.id
                   WHERE ij.exam_id = e.id
                   ORDER BY ij.created_at ASC LIMIT 1),
                  e.created_at
                ) AS uploaded_at,
                (SELECT COUNT(*) FROM exam_questions eq
                 WHERE eq.exam_version_id = e.current_version_id
                   AND (e.enable_essay = 1 OR eq.question_type != 'essay')) AS active_question_count
              FROM exams e
              LEFT JOIN exam_versions ev ON ev.id = e.current_version_id
              WHERE e.status = 'published'`,
        args: [],
      }),
      assignTargets.length > 0
        ? db.execute({
            sql: `SELECT exam_id, target_class, due_at, scoring_policy, is_required, is_pinned, note
                  FROM exam_assignments
                  WHERE target_class IN (${assignTargets.map(() => '?').join(',')}) AND is_active = 1`,
            args: assignTargets,
          })
        : Promise.resolve({ rows: [] }),
      db.execute({
        sql: `SELECT exam_id, reason FROM exam_exemptions WHERE external_student_id = ?`,
        args: [extId],
      }),
      db.execute({
        sql: `SELECT a.id AS attempt_id, a.exam_id, a.student_id, a.class_name AS attempt_class_name,
                     a.version_number, a.attempt_number, a.status, a.started_at, a.submitted_at,
                     e.exam_code, e.title AS exam_title, e.grade AS exam_grade,
                     e.content_category, e.periodic_term, e.chapter_name, e.lesson_name, e.semester,
                     e.allow_retake, e.score_release_mode, e.scores_released,
                     er.objective_score, er.essay_score, er.total_score, er.max_score, er.grading_status, er.completed_seconds
              FROM exam_attempts a
              JOIN exams e ON e.id = a.exam_id
              LEFT JOIN exam_results er ON er.attempt_id = a.id
              WHERE a.student_id = ?
              ORDER BY COALESCE(a.submitted_at, a.started_at) DESC`,
        args: [studentId],
      }),
    ]);

  // Index assignments & exemptions
  const assignByExam = new Map<
    string,
    {
      dueAt: string | null;
      scoringPolicy: ScoringPolicy;
      isRequired: boolean;
      isPinned: boolean;
      targetClass: string;
    }
  >();
  for (const r of assignRes.rows) {
    const exIdKey = String(r.exam_id);
    const tc = normalizeClassCode(String(r.target_class || ''));
    const existingAsg = assignByExam.get(exIdKey);
    if (existingAsg && existingAsg.targetClass === authoritativeClass && tc !== authoritativeClass) {
      continue;
    }
    const polRaw = String(r.scoring_policy || 'highest');
    const scoringPolicy: ScoringPolicy =
      polRaw === 'latest' || polRaw === 'first' ? polRaw : 'highest';
    assignByExam.set(exIdKey, {
      dueAt: r.due_at ? String(r.due_at) : null,
      scoringPolicy,
      isRequired: Number(r.is_required ?? 1) === 1,
      isPinned: Number(r.is_pinned ?? 0) === 1,
      targetClass: tc,
    });
  }

  const exemptExamIds = new Set<string>(exemptRes.rows.map((r) => String(r.exam_id)));

  // Index student attempts per examId
  interface StudentAttemptLite {
    attemptId: string;
    examId: string;
    examCode: string;
    examTitle: string;
    examGrade: string;
    attemptClassName: string;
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
    scoreReleased: boolean;
    allowRetake: boolean;
    contentCategory: ContentCategory;
    periodicTerm: PeriodicTerm | null;
    chapterName: string | null;
    lessonName: string | null;
    semester: string;
  }

  const myAttemptsByExam = new Map<string, StudentAttemptLite[]>();
  for (const r of myAttemptsRes.rows) {
    const exId = String(r.exam_id);
    const total = Number(r.total_score || 0);
    const max = Number(r.max_score || 10) || 10;
    const isReleased =
      String(r.score_release_mode || 'immediate') === 'immediate' ||
      Number(r.scores_released || 0) === 1;
    const item: StudentAttemptLite = {
      attemptId: String(r.attempt_id),
      examId: exId,
      examCode: String(r.exam_code || ''),
      examTitle: String(r.exam_title || ''),
      examGrade: normalizeGradeCode(String(r.exam_grade || '')),
      attemptClassName: normalizeClassCode(String(r.attempt_class_name || '')),
      studentId,
      versionNumber: Number(r.version_number || 1),
      attemptNumber: Number(r.attempt_number || 1),
      status: String(r.status || ''),
      startedAt: String(r.started_at || ''),
      submittedAt: String(r.submitted_at || r.started_at || ''),
      objectiveScore: Number(r.objective_score || 0),
      essayScore: Number(r.essay_score || 0),
      totalScore: Number(total.toFixed(2)),
      maxScore: Number(max.toFixed(2)),
      scaled10: toScaled10(total, max),
      gradingStatus: String(r.grading_status || 'auto_graded'),
      completedSeconds: Number(r.completed_seconds || 0),
      scoreReleased: isReleased,
      allowRetake: Number(r.allow_retake ?? 1) === 1,
      contentCategory: String(r.content_category || 'unclassified') as ContentCategory,
      periodicTerm: r.periodic_term ? (String(r.periodic_term) as PeriodicTerm) : null,
      chapterName: r.chapter_name ? String(r.chapter_name) : null,
      lessonName: r.lesson_name ? String(r.lesson_name) : null,
      semester: String(r.semester || ''),
    };
    const arr = myAttemptsByExam.get(exId) || [];
    arr.push(item);
    myAttemptsByExam.set(exId, arr);
  }

  // Filter published exams for authoritativeGrade ONLY (student class 6 -> grade 6 tree; never leak other grades unless transferred history)
  const gradePublishedRaw = allPublishedRes.rows
    .map((r) => {
      const id = String(r.id);
      const normGrade = normalizeGradeCode(String(r.grade || ''));
      const uploadedAt = String(r.uploaded_at || r.created_at || r.updated_at || nowIso);
      const uploadBatchKey = r.upload_batch_id ? String(r.upload_batch_id) : `exam_${id}`;
      return {
        id,
        examCode: String(r.exam_code || ''),
        title: String(r.title || ''),
        grade: normGrade,
        contentCategory: String(r.content_category || 'unclassified') as ContentCategory,
        periodicTerm: r.periodic_term ? (String(r.periodic_term) as PeriodicTerm) : null,
        chapterName: r.chapter_name ? String(r.chapter_name) : null,
        lessonName: r.lesson_name ? String(r.lesson_name) : null,
        semester: String(r.semester || ''),
        durationMinutes: Number(r.duration_minutes || 60),
        allowRetake: Number(r.allow_retake ?? 1) === 1,
        scoreReleased:
          String(r.score_release_mode || 'immediate') === 'immediate' ||
          Number(r.scores_released || 0) === 1,
        openAt: r.open_at ? String(r.open_at) : null,
        closeAt: r.close_at ? String(r.close_at) : null,
        uploadedAt,
        updatedAt: String(r.updated_at || uploadedAt),
        uploadBatchKey,
        questionCount: Number(r.active_question_count || 0),
        maxScore: Number(Number(r.version_total_points || 10).toFixed(2)),
      };
    })
    .filter((ex) => allowedGradeSet.has(ex.grade));

  // Compute sequential upload rounds per grade & per leaf node ("Lần 1, Lần 2...")
  const getNodeScopeKey = (ex: (typeof gradePublishedRaw)[number]): string => {
    if (ex.grade === 'TS10' || ex.grade === 'TNTHPT') return `grade:${ex.grade}`;
    if (ex.contentCategory === 'periodic') return `periodic:${ex.grade}:${ex.periodicTerm || '__OTHER__'}`;
    if (ex.contentCategory === 'regular') {
      return `regular:${ex.grade}:${ex.chapterName || '__GENERAL__'}:${ex.lessonName || '__CHAPTER__'}`;
    }
    return `unclassified:${ex.grade}`;
  };

  const gradeBatchMap = new Map<string, { earliestAt: string; round: number }>();
  const nodeBatchMap = new Map<string, Map<string, { earliestAt: string; round: number }>>();
  for (const ex of gradePublishedRaw) {
    const curG = gradeBatchMap.get(ex.uploadBatchKey);
    if (!curG || ex.uploadedAt < curG.earliestAt) {
      gradeBatchMap.set(ex.uploadBatchKey, { earliestAt: ex.uploadedAt, round: 1 });
    }
    const nk = getNodeScopeKey(ex);
    let nm = nodeBatchMap.get(nk);
    if (!nm) {
      nm = new Map();
      nodeBatchMap.set(nk, nm);
    }
    const curN = nm.get(ex.uploadBatchKey);
    if (!curN || ex.uploadedAt < curN.earliestAt) {
      nm.set(ex.uploadBatchKey, { earliestAt: ex.uploadedAt, round: 1 });
    }
  }
  Array.from(gradeBatchMap.entries())
    .sort((a, b) => a[1].earliestAt.localeCompare(b[1].earliestAt) || a[0].localeCompare(b[0]))
    .forEach(([k, meta], idx) => gradeBatchMap.set(k, { earliestAt: meta.earliestAt, round: idx + 1 }));
  for (const nm of nodeBatchMap.values()) {
    Array.from(nm.entries())
      .sort((a, b) => a[1].earliestAt.localeCompare(b[1].earliestAt) || a[0].localeCompare(b[0]))
      .forEach(([k, meta], idx) => nm.set(k, { earliestAt: meta.earliestAt, round: idx + 1 }));
  }

  // Convert each published exam in grade into TreeExamItem
  const treeItems: TreeExamItem[] = gradePublishedRaw.map((ex) => {
    const asg = assignByExam.get(ex.id);
    const isAssigned = Boolean(asg);
    const isRequired = Boolean(asg && asg.isRequired);
    const isPinned = Boolean(asg && asg.isPinned);
    const isExempt = exemptExamIds.has(ex.id);
    const dueAt = asg ? asg.dueAt : null;
    const isOverdue = Boolean(isAssigned && dueAt && dueAt < nowIso);
    const isDueSoon = Boolean(isAssigned && dueAt && dueAt >= nowIso && dueAt <= dueSoonCutoffIso);
    const isWindowLocked = Boolean((ex.openAt && ex.openAt > nowIso) || (ex.closeAt && ex.closeAt < nowIso));

    const scoringPolicy: ScoringPolicy = asg
      ? asg.scoringPolicy
      : ex.allowRetake
      ? 'highest'
      : 'first';

    const allAttempts = myAttemptsByExam.get(ex.id) || [];
    const submitted = allAttempts.filter((a) => a.status !== 'in_progress');
    const hasInProgress = allAttempts.some((a) => a.status === 'in_progress');
    const hasSubmission = submitted.length > 0;
    const official = hasSubmission && ex.scoreReleased ? pickOfficialAttemptByPolicy(submitted, scoringPolicy) : null;
    const officialScore10 = official ? official.scaled10 : null;
    const totalScore = official ? official.totalScore : null;
    const latestSubmittedAt = hasSubmission ? submitted[0].submittedAt : null;

    let statusCode: ExamItemStatusCode = 'practice';
    let statusLabel = 'Tự luyện';
    const statusBadges: string[] = [];

    if (isExempt) {
      statusCode = 'exempt';
      statusLabel = 'Được miễn';
      statusBadges.push('Được miễn');
    } else if (hasSubmission && !ex.scoreReleased) {
      statusCode = 'pending_release';
      statusLabel = 'Chờ kết quả';
      statusBadges.push('Chờ kết quả');
    } else if (hasSubmission && officialScore10 !== null) {
      statusCode = 'done';
      statusLabel = `Đã làm – ${formatScoreVn(officialScore10)} điểm`;
      statusBadges.push(statusLabel);
    } else if (hasInProgress) {
      statusCode = 'in_progress';
      statusLabel = 'Đang làm';
      statusBadges.push('Đang làm');
      if (isDueSoon) statusBadges.push('Sắp hết hạn');
    } else if (isWindowLocked) {
      statusCode = 'locked';
      statusLabel = 'Đã khóa';
      statusBadges.push('Đã khóa');
    } else if (isOverdue) {
      statusCode = 'overdue';
      statusLabel = 'Quá hạn';
      statusBadges.push('Quá hạn');
    } else if (isRequired || isAssigned) {
      statusCode = 'not_started';
      statusLabel = isDueSoon ? 'Chưa làm – Sắp hết hạn' : 'Chưa làm';
      statusBadges.push('Chưa làm');
      if (isDueSoon) statusBadges.push('Sắp hết hạn');
    } else {
      statusCode = 'practice';
      statusLabel = 'Tự luyện';
      statusBadges.push('Chưa làm', 'Tự luyện');
    }

    const nk = getNodeScopeKey(ex);
    const nodeRound = nodeBatchMap.get(nk)?.get(ex.uploadBatchKey)?.round || 1;
    const gradeRound = gradeBatchMap.get(ex.uploadBatchKey)?.round || 1;

    return {
      examId: ex.id,
      examCode: ex.examCode,
      title: ex.title,
      grade: ex.grade,
      contentCategory: ex.contentCategory,
      periodicTerm: ex.periodicTerm,
      chapterName: ex.chapterName,
      lessonName: ex.lessonName,
      semester: ex.semester,
      durationMinutes: ex.durationMinutes,
      allowRetake: ex.allowRetake,
      scoreReleased: ex.scoreReleased,
      uploadedAt: ex.uploadedAt,
      uploadRound: gradeRound,
      nodeUploadRound: nodeRound,
      questionCount: ex.questionCount,
      maxScore: ex.maxScore,
      isAssigned,
      isRequired,
      isPinned,
      isExempt,
      isLocked: isWindowLocked && !hasSubmission,
      dueAt,
      isDueSoon,
      isOverdue,
      scoringPolicy,
      attemptCount: submitted.length,
      hasInProgress,
      officialScore10,
      totalScore,
      latestSubmittedAt,
      statusCode,
      statusLabel,
      statusBadges,
    };
  });

  // Sort items nicely inside a leaf: nodeUploadRound ASC, uploadedAt ASC, title ASC
  const sortLeafExams = (list: TreeExamItem[]) =>
    list.sort(
      (a, b) =>
        a.nodeUploadRound - b.nodeUploadRound ||
        a.uploadedAt.localeCompare(b.uploadedAt) ||
        a.title.localeCompare(b.title, 'vi')
    );

  // Build Curriculum Tree (ONLY chapters/lessons/terms that actually have >= 1 published exam)
  const catalogChapters = catalog[authoritativeGrade] || [];
  const chapOrderMap = new Map<string, number>();
  const chapNumberMap = new Map<string, number>();
  const lessonOrderByChap = new Map<string, Map<string, number>>();
  const lessonCodeByChap = new Map<string, Map<string, string>>();

  catalogChapters.forEach((cc, cIdx) => {
    const ck = normalizeTextLoose(cc.chapterName);
    chapOrderMap.set(ck, cIdx);
    chapNumberMap.set(ck, cc.chapterNumber || cIdx + 1);
    const lOrder = new Map<string, number>();
    const lCode = new Map<string, string>();
    cc.lessons.forEach((ll, lIdx) => {
      const lk = normalizeTextLoose(ll.lessonName);
      lOrder.set(lk, lIdx);
      lCode.set(lk, ll.lessonCode || `B${lIdx + 1}`);
    });
    lessonOrderByChap.set(ck, lOrder);
    lessonCodeByChap.set(ck, lCode);
  });

  const primaryItems = treeItems.filter((x) => x.grade === authoritativeGrade);
  const regularItems = primaryItems.filter((x) => x.contentCategory === 'regular');
  const periodicItems = primaryItems.filter((x) => x.contentCategory === 'periodic');
  const unclassifiedItems = sortLeafExams(primaryItems.filter((x) => x.contentCategory === 'unclassified'));

  const extraTrackGrades = allowedGrades.filter((g) => g !== authoritativeGrade);
  const specialTracks = extraTrackGrades
    .map((sg) => {
      const exams = sortLeafExams(treeItems.filter((x) => x.grade === sg));
      if (exams.length === 0) return null;
      const doneCount = exams.filter((x) => x.statusCode === 'done' || x.statusCode === 'pending_release').length;
      const scores = exams.map((x) => x.officialScore10).filter((s): s is number => typeof s === 'number');
      const avgScore10 = scores.length
        ? Number((scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2))
        : null;
      return {
        nodeKey: `special:${sg}`,
        grade: sg,
        shortLabel: sg === 'TNTHPT' ? 'TNTHPTQG' : sg,
        label:
          sg === 'TS10'
            ? 'Luyện thi Tuyển sinh vào 10 (TS10)'
            : 'Luyện thi Tốt nghiệp THPT Quốc gia (TNTHPTQG)',
        totalExams: exams.length,
        completedExams: doneCount,
        uncompletedExams: exams.length - doneCount,
        progressPercent: exams.length ? Number(((doneCount / exams.length) * 100).toFixed(1)) : 0,
        averageScore10: avgScore10,
        exams,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const regularChapBuckets = new Map<
    string,
    { displayName: string; directExams: TreeExamItem[]; lessonBuckets: Map<string, { displayName: string; exams: TreeExamItem[] }> }
  >();

  for (const item of regularItems) {
    const chapDisplay = item.chapterName || 'Chuyên đề tổng hợp';
    const ck = normalizeTextLoose(chapDisplay);
    let cBucket = regularChapBuckets.get(ck);
    if (!cBucket) {
      cBucket = { displayName: chapDisplay, directExams: [], lessonBuckets: new Map() };
      regularChapBuckets.set(ck, cBucket);
    }
    if (!item.lessonName) {
      cBucket.directExams.push(item);
    } else {
      const lk = normalizeTextLoose(item.lessonName);
      let lBucket = cBucket.lessonBuckets.get(lk);
      if (!lBucket) {
        lBucket = { displayName: item.lessonName, exams: [] };
        cBucket.lessonBuckets.set(lk, lBucket);
      }
      lBucket.exams.push(item);
    }
  }

  const isDoneForCount = (x: TreeExamItem) => x.statusCode === 'done' || x.statusCode === 'pending_release';

  const regularNodes = Array.from(regularChapBuckets.entries())
    .sort((a, b) => {
      const oa = chapOrderMap.get(a[0]) ?? 9999;
      const ob = chapOrderMap.get(b[0]) ?? 9999;
      return oa !== ob ? oa - ob : a[1].displayName.localeCompare(b[1].displayName, 'vi');
    })
    .map(([ck, bucket], idx) => {
      const lOrder = lessonOrderByChap.get(ck) || new Map<string, number>();
      const lCode = lessonCodeByChap.get(ck) || new Map<string, string>();
      const lessons = Array.from(bucket.lessonBuckets.entries())
        .sort((a, b) => {
          const la = lOrder.get(a[0]) ?? 9999;
          const lb = lOrder.get(b[0]) ?? 9999;
          return la !== lb ? la - lb : a[1].displayName.localeCompare(b[1].displayName, 'vi');
        })
        .map(([lk, lb], lIdx) => {
          const exams = sortLeafExams(lb.exams);
          const doneCount = exams.filter(isDoneForCount).length;
          return {
            nodeKey: `lesson:${ck}:${lk}`,
            lessonCode: lCode.get(lk) || `B${lIdx + 1}`,
            lessonName: lb.displayName,
            totalExams: exams.length,
            completedExams: doneCount,
            uncompletedExams: exams.length - doneCount,
            exams,
          };
        });

      const directExams = sortLeafExams(bucket.directExams);
      const allChapExams = [...directExams, ...lessons.flatMap((l) => l.exams)];
      const doneCount = allChapExams.filter(isDoneForCount).length;
      const chapScores = allChapExams
        .map((x) => x.officialScore10)
        .filter((s): s is number => typeof s === 'number');
      const avgScore10 = chapScores.length
        ? Number((chapScores.reduce((s, v) => s + v, 0) / chapScores.length).toFixed(2))
        : null;

      return {
        nodeKey: `chapter:${ck}`,
        chapterNumber: chapNumberMap.get(ck) || idx + 1,
        chapterName: bucket.displayName,
        totalExams: allChapExams.length,
        completedExams: doneCount,
        uncompletedExams: allChapExams.length - doneCount,
        progressPercent: allChapExams.length ? Number(((doneCount / allChapExams.length) * 100).toFixed(1)) : 0,
        averageScore10: avgScore10,
        directExams,
        lessons,
      };
    });

  const periodicOrder: PeriodicTerm[] = ['GKI', 'CKI', 'GKII', 'CKII'];
  const periodicNodes = periodicOrder
    .map((term) => {
      const exams = sortLeafExams(periodicItems.filter((x) => x.periodicTerm === term));
      if (exams.length === 0) return null;
      const doneCount = exams.filter(isDoneForCount).length;
      const termScores = exams
        .map((x) => x.officialScore10)
        .filter((s): s is number => typeof s === 'number');
      const avgScore10 = termScores.length
        ? Number((termScores.reduce((s, v) => s + v, 0) / termScores.length).toFixed(2))
        : null;
      const semesterGroup = term === 'GKI' || term === 'CKI' ? 'Học kỳ I' : 'Học kỳ II';
      return {
        nodeKey: `periodic:${term}`,
        term,
        label: PERIODIC_TERM_LABELS[term],
        semesterGroup,
        totalExams: exams.length,
        completedExams: doneCount,
        uncompletedExams: exams.length - doneCount,
        progressPercent: exams.length ? Number(((doneCount / exams.length) * 100).toFixed(1)) : 0,
        averageScore10: avgScore10,
        exams,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Dashboard 6 KPIs (each examId deduplicated into 1 item)
  const totalExams = treeItems.length;
  const completedExams = treeItems.filter(isDoneForCount).length;
  const uncompletedExams = Math.max(0, totalExams - completedExams);

  const mandatoryItems = treeItems.filter((x) => x.isRequired && !x.isExempt);
  const mandatoryTotalCount = mandatoryItems.length;
  const mandatoryCompletedCount = mandatoryItems.filter(isDoneForCount).length;
  const mandatoryPendingCount = Math.max(0, mandatoryTotalCount - mandatoryCompletedCount);

  const releasedScores = treeItems
    .map((x) => x.officialScore10)
    .filter((s): s is number => typeof s === 'number');
  const averageScore10 = releasedScores.length
    ? Number((releasedScores.reduce((s, v) => s + v, 0) / releasedScores.length).toFixed(2))
    : null;

  const bankProgressPercent = totalExams
    ? Number(((completedExams / totalExams) * 100).toFixed(1))
    : 0;
  const mandatoryProgressPercent = mandatoryTotalCount
    ? Number(((mandatoryCompletedCount / mandatoryTotalCount) * 100).toFixed(1))
    : null;

  // Chapter / Term / Exam-prep summary stats for chart & progress bars
  const chapterStats = [
    ...regularNodes.map((c) => ({
      nodeKey: c.nodeKey,
      label: c.chapterName,
      category: 'regular' as const,
      totalExams: c.totalExams,
      completedExams: c.completedExams,
      progressPercent: c.progressPercent,
      averageScore10: c.averageScore10,
    })),
    ...periodicNodes.map((p) => ({
      nodeKey: p.nodeKey,
      label: p.label,
      category: 'periodic' as const,
      semesterGroup: p.semesterGroup,
      totalExams: p.totalExams,
      completedExams: p.completedExams,
      progressPercent: p.progressPercent,
      averageScore10: p.averageScore10,
    })),
    ...specialTracks.map((tr) => ({
      nodeKey: tr.nodeKey,
      label: tr.label,
      category: 'special' as const,
      totalExams: tr.totalExams,
      completedExams: tr.completedExams,
      progressPercent: tr.progressPercent,
      averageScore10: tr.averageScore10,
    })),
  ];

  // Score timeline sorted chronologically for charting & filters
  const scoreTimeline = treeItems
    .filter((x) => typeof x.officialScore10 === 'number' && x.latestSubmittedAt)
    .map((x) => {
      let semesterKey: 'HK1' | 'HK2' | 'OTHER' = 'OTHER';
      if (x.periodicTerm === 'GKI' || x.periodicTerm === 'CKI') semesterKey = 'HK1';
      else if (x.periodicTerm === 'GKII' || x.periodicTerm === 'CKII') semesterKey = 'HK2';
      else if (/học kỳ\s*(1|i)\b/i.test(x.semester)) semesterKey = 'HK1';
      else if (/học kỳ\s*(2|ii)\b/i.test(x.semester)) semesterKey = 'HK2';
      return {
        examId: x.examId,
        title: x.title,
        score10: x.officialScore10 as number,
        submittedAt: x.latestSubmittedAt as string,
        contentCategory: x.contentCategory,
        chapterName: x.chapterName,
        periodicTerm: x.periodicTerm,
        semesterKey,
      };
    })
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  // Highlights (Recent, Best, Review Needed)
  const completedReleased = treeItems
    .filter((x) => x.statusCode === 'done' && typeof x.officialScore10 === 'number')
    .sort((a, b) => (b.latestSubmittedAt || '').localeCompare(a.latestSubmittedAt || ''));

  const recentExams = completedReleased.slice(0, 5);
  const bestExams = [...completedReleased]
    .filter((x) => (x.officialScore10 ?? 0) >= 8.0)
    .sort((a, b) => (b.officialScore10 ?? 0) - (a.officialScore10 ?? 0))
    .slice(0, 4);
  const reviewNeededExams = [...completedReleased]
    .filter((x) => (x.officialScore10 ?? 10) < 7.0)
    .sort((a, b) => (a.officialScore10 ?? 10) - (b.officialScore10 ?? 10))
    .slice(0, 5);

  // Determine current chapter/lesson strictly from teacher pinned assignments or curriculum order (never guess ahead randomly)
  const pinnedActive = treeItems.find(
    (x) => x.isPinned && !isDoneForCount(x) && !x.isExempt && !x.isLocked
  );
  const activeRegularOrderList: Array<{ item: TreeExamItem; chapIdx: number; lessonIdx: number }> = [];
  regularNodes.forEach((chap, cIdx) => {
    chap.directExams.forEach((ex) => activeRegularOrderList.push({ item: ex, chapIdx: cIdx, lessonIdx: 0 }));
    chap.lessons.forEach((les, lIdx) => {
      les.exams.forEach((ex) => activeRegularOrderList.push({ item: ex, chapIdx: cIdx, lessonIdx: lIdx + 1 }));
    });
  });

  // Current progress chapter: pinned chapter OR earliest chapter that has undone work (or where student last completed)
  let currentChapterIdx = 0;
  let currentLessonIdx = 0;
  if (pinnedActive && pinnedActive.chapterName) {
    const found = activeRegularOrderList.find((x) => x.item.examId === pinnedActive.examId);
    if (found) {
      currentChapterIdx = found.chapIdx;
      currentLessonIdx = found.lessonIdx;
    }
  } else {
    const firstUndone = activeRegularOrderList.find(
      (x) => !isDoneForCount(x.item) && !x.item.isExempt && !x.item.isLocked
    );
    if (firstUndone) {
      currentChapterIdx = firstUndone.chapIdx;
      currentLessonIdx = firstUndone.lessonIdx;
    }
  }

  // Build "ĐỀ NÊN LÀM TIẾP THEO" (3–5 exams strictly by 6-level priority rules)
  const recommendationsRaw: RecommendedExamItem[] = [];
  const addedRecIds = new Set<string>();
  const pushRec = (item: TreeExamItem, priority: number, reason: string, actionLabel: string) => {
    if (recommendationsRaw.length >= 5 || addedRecIds.has(item.examId)) return;
    addedRecIds.add(item.examId);
    recommendationsRaw.push({ ...item, priority, reason, actionLabel });
  };

  // Priority 1: Mandatory due soon or overdue (still unlocked & undone)
  for (const ex of treeItems
    .filter((x) => x.isRequired && !x.isExempt && !isDoneForCount(x) && !x.isLocked && (x.isDueSoon || x.isOverdue))
    .sort((a, b) => (a.dueAt || '').localeCompare(b.dueAt || ''))) {
    pushRec(
      ex,
      1,
      ex.isOverdue ? 'Bài bắt buộc đã quá hạn nhưng vẫn đang mở' : 'Bài bắt buộc sắp đến hạn nộp',
      ex.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay'
    );
  }

  // Priority 2: Other mandatory pending (pinned first, then earliest due/curriculum order)
  for (const ex of treeItems
    .filter((x) => x.isRequired && !x.isExempt && !isDoneForCount(x) && !x.isLocked)
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || (a.dueAt || '9999').localeCompare(b.dueAt || '9999'))) {
    pushRec(
      ex,
      2,
      ex.isPinned ? 'Bài được giáo viên ghim bắt buộc hoàn thành' : 'Bài kiểm tra bắt buộc chưa hoàn thành',
      ex.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay'
    );
  }

  // Priority 3: Current lesson undone
  for (const entry of activeRegularOrderList.filter(
    (e) =>
      e.chapIdx === currentChapterIdx &&
      e.lessonIdx === currentLessonIdx &&
      !isDoneForCount(e.item) &&
      !e.item.isExempt &&
      !e.item.isLocked
  )) {
    pushRec(
      entry.item,
      3,
      'Thuộc bài học hiện tại em chưa làm',
      entry.item.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay'
    );
  }

  // Priority 4: Current chapter undone
  for (const entry of activeRegularOrderList.filter(
    (e) =>
      e.chapIdx === currentChapterIdx &&
      !isDoneForCount(e.item) &&
      !e.item.isExempt &&
      !e.item.isLocked
  )) {
    pushRec(
      entry.item,
      4,
      'Thuộc chương hiện tại chưa luyện hết',
      entry.item.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay'
    );
  }

  // Priority 5: Practice matching progress (follow curriculum chapter order + periodic, don't jump way ahead unless earlier chapters finished)
  for (const entry of activeRegularOrderList.filter(
    (e) => !isDoneForCount(e.item) && !e.item.isExempt && !e.item.isLocked
  )) {
    pushRec(
      entry.item,
      5,
      'Đề tự luyện tiếp theo phù hợp tiến độ',
      entry.item.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay'
    );
  }
  for (const ex of periodicItems.filter((e) => !isDoneForCount(e) && !e.isExempt && !e.isLocked)) {
    pushRec(ex, 5, 'Đề kiểm tra định kỳ theo kế hoạch ôn tập', ex.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay');
  }
  for (const tr of specialTracks) {
    for (const ex of tr.exams.filter((e) => !isDoneForCount(e) && !e.isExempt && !e.isLocked)) {
      const prepReason =
        tr.grade === 'TS10'
          ? 'Đề luyện thi Tuyển sinh vào 10 (dành cho lớp 9)'
          : 'Đề luyện thi Tốt nghiệp THPT QG (dành cho lớp 12)';
      pushRec(ex, 5, prepReason, ex.hasInProgress ? 'Tiếp tục làm' : 'Làm bài ngay');
    }
  }

  // Priority 6: Completed exams that allow retake and have lower score (< 8.5) to improve mastery
  for (const ex of [...completedReleased]
    .filter((e) => e.allowRetake && !e.isLocked && (e.officialScore10 ?? 10) < 8.5)
    .sort((a, b) => (a.officialScore10 ?? 10) - (b.officialScore10 ?? 10))) {
    pushRec(ex, 6, 'Có thể làm lại để củng cố & cải thiện điểm', 'Làm lại để cải thiện');
  }

  const allUndoneEligibleCount = treeItems.filter(
    (x) => !isDoneForCount(x) && !x.isExempt && !x.isLocked
  ).length;
  const allCompleted = totalExams > 0 && allUndoneEligibleCount === 0;

  let autoExpandNodeKey: string | null = null;
  const firstRec = recommendationsRaw[0];
  if (firstRec) {
    if (firstRec.grade !== authoritativeGrade && extraTrackGrades.includes(firstRec.grade)) {
      autoExpandNodeKey = `special:${firstRec.grade}`;
    } else if (firstRec.contentCategory === 'regular' && firstRec.chapterName) {
      autoExpandNodeKey = `chapter:${normalizeTextLoose(firstRec.chapterName)}`;
    } else if (firstRec.contentCategory === 'periodic' && firstRec.periodicTerm) {
      autoExpandNodeKey = `periodic:${firstRec.periodicTerm}`;
    }
  } else if (regularNodes[0]) {
    autoExpandNodeKey = regularNodes[0].nodeKey;
  } else if (periodicNodes[0]) {
    autoExpandNodeKey = periodicNodes[0].nodeKey;
  } else if (specialTracks[0]) {
    autoExpandNodeKey = specialTracks[0].nodeKey;
  }

  // Historical attempts from OTHER grades (preserved safely after grade/class transitions!)
  const currentExamIds = new Set(treeItems.map((x) => x.examId));
  const otherGradeGroups = new Map<string, StudentAttemptLite[]>();
  for (const [exId, list] of myAttemptsByExam.entries()) {
    if (currentExamIds.has(exId)) continue;
    const submitted = list.filter((a) => a.status !== 'in_progress');
    if (!submitted.length) continue;
    otherGradeGroups.set(exId, submitted);
  }
  const otherGradeHistory = Array.from(otherGradeGroups.values()).map((list) => {
    const first = list[0];
    const pol: ScoringPolicy = first.allowRetake ? 'highest' : 'first';
    const official = first.scoreReleased ? pickOfficialAttemptByPolicy(list, pol) : null;
    return {
      examId: first.examId,
      examCode: first.examCode,
      title: first.examTitle,
      grade: first.examGrade,
      gradeLabel: formatGradeLabel(first.examGrade),
      attemptClassName: first.attemptClassName,
      attemptCount: list.length,
      scoreReleased: first.scoreReleased,
      officialScore10: official ? official.scaled10 : null,
      latestSubmittedAt: list[0].submittedAt,
    };
  });

  // Compute Overall Class Rank & Grade Rank strictly at Backend (never leak peer names/scores!)
  const { overallClassRank, overallGradeRank } = await computeOverallClassAndGradeRanks({
    db,
    studentId,
    studentClass: authoritativeClass,
    targetGrade: authoritativeGrade,
    treeItems,
    nowIso,
  });

  const displayTitle =
    specialTracks.length > 0
      ? `${formatGradeLabel(authoritativeGrade)} & ${specialTracks.map((t) => t.shortLabel).join(', ')}`
      : formatGradeLabel(authoritativeGrade);

  return {
    linked: true,
    externalStudentId: extId,
    catalogVersion,
    updatedAt: nowIso,
    student: {
      id: studentId,
      studentCode: String(stRow.student_code),
      fullName: String(stRow.full_name),
      className: authoritativeClass,
      grade: authoritativeGrade,
      allowedGrades,
      gradeLabel: formatGradeLabel(authoritativeGrade),
    },
    dashboard: {
      totalExams,
      completedExams,
      uncompletedExams,
      mandatoryTotalCount,
      mandatoryCompletedCount,
      mandatoryPendingCount,
      averageScore10,
      bankProgressPercent,
      mandatoryProgressPercent,
    },
    overallClassRank,
    overallGradeRank,
    recommendedExams: recommendationsRaw,
    allCompleted,
    autoExpandNodeKey,
    tree: {
      grade: authoritativeGrade,
      gradeLabel: formatGradeLabel(authoritativeGrade),
      displayTitle,
      regular: regularNodes,
      periodic: periodicNodes,
      specialTracks,
      unclassified: unclassifiedItems,
    },
    chapterStats,
    scoreTimeline,
    highlights: {
      recentExams,
      bestExams,
      reviewNeededExams,
    },
    otherGradeHistory,
  };
}

async function computeOverallClassAndGradeRanks(params: {
  db: Awaited<ReturnType<typeof getDb>>;
  studentId: string;
  studentClass: string;
  targetGrade: string;
  treeItems: TreeExamItem[];
  nowIso: string;
}): Promise<{ overallClassRank: RankSummary; overallGradeRank: RankSummary }> {
  const { db, studentId, studentClass, targetGrade, treeItems, nowIso } = params;

  const releasedTreeExams = treeItems.filter((e) => e.scoreReleased);
  const myDoneIds = releasedTreeExams
    .filter((e) => e.statusCode === 'done' && e.officialScore10 !== null)
    .map((e) => e.examId);

  const insufficient = (basis: string): RankSummary => ({
    rank: null,
    totalEligible: 0,
    tier: null,
    tierLabel: null,
    displayRank: '',
    tentative: false,
    smallGroup: true,
    insufficientData: true,
    message: 'Chưa đủ dữ liệu xếp hạng.',
    updatedAt: nowIso,
    basis,
  });

  if (!targetGrade || myDoneIds.length === 0) {
    return {
      overallClassRank: insufficient('class_none'),
      overallGradeRank: insufficient('grade_none'),
    };
  }

  // Map scoring policy & scale for each published released exam in this grade
  const policyByExam = new Map<string, ScoringPolicy>();
  const assignedIds: string[] = [];
  for (const ex of releasedTreeExams) {
    policyByExam.set(ex.examId, ex.scoringPolicy);
    if (ex.isAssigned && ex.isRequired && !ex.isExempt) assignedIds.push(ex.examId);
  }

  // Only consider center-linked students (s.external_student_id IS NOT NULL) so outside students don't pollute rankings!
  const gradeExamIds = releasedTreeExams.map((e) => e.examId);
  const ph = gradeExamIds.map(() => '?').join(',');
  const peerAttemptsRes = await db.execute({
    sql: `SELECT a.id AS attempt_id, a.student_id, a.exam_id, a.submitted_at, a.started_at,
                 s.class_name AS student_class_name,
                 er.total_score, er.max_score
          FROM exam_attempts a
          JOIN students s ON s.id = a.student_id
          JOIN exams e ON e.id = a.exam_id
          JOIN exam_results er ON er.attempt_id = a.id
          WHERE s.external_student_id IS NOT NULL
            AND a.exam_id IN (${ph})
            AND a.status != 'in_progress'
            AND (e.score_release_mode = 'immediate' OR e.scores_released = 1)`,
    args: gradeExamIds,
  });

  interface PeerScoreRow {
    studentId: string;
    studentClassName: string;
    examId: string;
    submittedAt: string;
    scaled10: number;
  }

  const peerRowsByExam = new Map<string, Map<string, PeerScoreRow[]>>();
  for (const r of peerAttemptsRes.rows) {
    const sClass = normalizeClassCode(String(r.student_class_name || ''));
    const sGrade = extractGradeFromClassName(sClass);
    if (!isPeerInExamGradeCohort(sGrade, targetGrade, targetGrade)) continue;

    const exId = String(r.exam_id);
    const sid = String(r.student_id);
    const scaled10 = toScaled10(Number(r.total_score || 0), Number(r.max_score || 10) || 10);

    let stuMap = peerRowsByExam.get(exId);
    if (!stuMap) {
      stuMap = new Map();
      peerRowsByExam.set(exId, stuMap);
    }
    const arr = stuMap.get(sid) || [];
    arr.push({
      studentId: sid,
      studentClassName: sClass,
      examId: exId,
      submittedAt: String(r.submitted_at || r.started_at || ''),
      scaled10,
    });
    stuMap.set(sid, arr);
  }

  // Helper to resolve each student's official score on a given examId
  const getOfficialMapForExam = (exId: string, onlyClass?: string): Map<string, number> => {
    const out = new Map<string, number>();
    const stuMap = peerRowsByExam.get(exId);
    if (!stuMap) return out;
    const pol = policyByExam.get(exId) || 'highest';
    for (const [sid, list] of stuMap.entries()) {
      if (onlyClass && list[0].studentClassName !== onlyClass) continue;
      const chosen = pickOfficialAttemptByPolicy(
        list.map((l) => ({
          attemptId: '',
          examId: l.examId,
          examCode: '',
          examTitle: '',
          studentId: l.studentId,
          versionNumber: 1,
          attemptNumber: 1,
          status: 'submitted',
          startedAt: l.submittedAt,
          submittedAt: l.submittedAt,
          objectiveScore: 0,
          essayScore: 0,
          totalScore: l.scaled10,
          maxScore: 10,
          scaled10: l.scaled10,
          gradingStatus: 'auto_graded',
          completedSeconds: 0,
        })),
        pol
      );
      if (chosen) out.set(sid, chosen.scaled10);
    }
    return out;
  };

  // 1) CLASS RANKING: use assigned exams in class if student completed any; otherwise comparable common exams done by >= 2 class peers
  let overallClassRank = insufficient('class_none');
  if (studentClass) {
    const myAssignedDone = assignedIds.filter((id) => myDoneIds.includes(id));
    const classTargetExamIds =
      myAssignedDone.length > 0
        ? assignedIds
        : myDoneIds.filter((exId) => getOfficialMapForExam(exId, studentClass).size >= 2);

    if (classTargetExamIds.length > 0) {
      const peerScores = new Map<string, number[]>();
      for (const exId of classTargetExamIds) {
        const m = getOfficialMapForExam(exId, studentClass);
        for (const [sid, sc] of m.entries()) {
          const arr = peerScores.get(sid) || [];
          arr.push(sc);
          peerScores.set(sid, arr);
        }
      }
      const entries = Array.from(peerScores.entries()).map(([sid, arr]) => ({
        studentId: sid,
        score: Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2)),
      }));
      overallClassRank = computeCompetitionRank(entries, studentId, nowIso, {
        basis: myAssignedDone.length > 0 ? 'class_assigned' : 'class_shared_exams',
      });
    }
  }

  // 2) GRADE RANKING: strictly require SAME examId(s) taken across multiple classes or >= 2 grade peers sharing the same examId!
  // Never merge disjoint exams of 8A vs 8B into a fake grade ranking!
  let overallGradeRank = insufficient('grade_disjoint');
  const sharedGradeExamIds = myDoneIds.filter((exId) => {
    const m = getOfficialMapForExam(exId);
    return m.size >= 2 && m.has(studentId);
  });

  if (sharedGradeExamIds.length > 0) {
    // Only rank on the exact subset of shared exam_ids where BOTH my student and peers have valid released scores,
    // preferring periodic/assigned common exams or the common exam(s) the student actually participated in.
    const periodicShared = sharedGradeExamIds.filter((id) =>
      releasedTreeExams.some((e) => e.examId === id && e.contentCategory === 'periodic')
    );
    const rankExamIds = periodicShared.length > 0 ? periodicShared : sharedGradeExamIds;

    // Group scores per student strictly for the intersection of exams in rankExamIds they & myStudent share
    // If multiple shared exams exist, average only across peers who also completed >= 1 of those SAME exams;
    // even stricter: if peers in different classes have 0 overlap in exam_ids with myStudent, they are excluded naturally!
    const peerScores = new Map<string, number[]>();
    for (const exId of rankExamIds) {
      const m = getOfficialMapForExam(exId);
      for (const [sid, sc] of m.entries()) {
        const arr = peerScores.get(sid) || [];
        arr.push(sc);
        peerScores.set(sid, arr);
      }
    }
    const entries = Array.from(peerScores.entries()).map(([sid, arr]) => ({
      studentId: sid,
      score: Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2)),
    }));
    overallGradeRank = computeCompetitionRank(entries, studentId, nowIso, {
      basis: 'grade_same_exam_set',
    });
  }

  return { overallClassRank, overallGradeRank };
}

export async function computeStudentExamDetail(
  externalStudentId: string,
  examId: string,
  options?: { gradeOverride?: string; classOverride?: string }
) {
  const db = await getDb();
  const extId = String(externalStudentId || '').trim();
  const cleanExamId = String(examId || '').trim();
  const nowIso = new Date().toISOString();

  if (!extId || !cleanExamId) {
    throw new Error('Thiếu mã học sinh hoặc mã đề kiểm tra.');
  }

  const [studentRes, examRes] = await Promise.all([
    db.execute({
      sql: `SELECT id, external_student_id, student_code, full_name, class_name
            FROM students
            WHERE external_student_id = ?
            LIMIT 1`,
      args: [extId],
    }),
    db.execute({
      sql: `SELECT e.*, ev.total_points AS version_total_points,
                   (SELECT COUNT(*) FROM exam_questions eq
                    WHERE eq.exam_version_id = e.current_version_id
                      AND (e.enable_essay = 1 OR eq.question_type != 'essay')) AS active_question_count
            FROM exams e
            LEFT JOIN exam_versions ev ON ev.id = e.current_version_id
            WHERE e.id = ? AND e.status = 'published'
            LIMIT 1`,
      args: [cleanExamId],
    }),
  ]);

  if (studentRes.rows.length === 0) {
    throw new Error('Không tìm thấy học sinh đã liên kết.');
  }
  if (examRes.rows.length === 0) {
    throw new Error('Đề kiểm tra không tồn tại hoặc chưa được công bố.');
  }

  const stRow = studentRes.rows[0];
  const exRow = examRes.rows[0];
  const studentId = String(stRow.id);
  const studentClass = options?.classOverride
    ? normalizeClassCode(options.classOverride)
    : normalizeClassCode(String(stRow.class_name || ''));
  const targetGrade = extractGradeFromClassName(studentClass, options?.gradeOverride);
  const examGrade = normalizeGradeCode(String(exRow.grade || ''));

  const isReleased =
    String(exRow.score_release_mode || 'immediate') === 'immediate' ||
    Number(exRow.scores_released || 0) === 1;
  const allowRetake = Number(exRow.allow_retake ?? 1) === 1;
  const openAt = exRow.open_at ? String(exRow.open_at) : null;
  const closeAt = exRow.close_at ? String(exRow.close_at) : null;
  const isWindowLocked = Boolean((openAt && openAt > nowIso) || (closeAt && closeAt < nowIso));

  const [assignRes, exemptRes, myAttemptsRes] = await Promise.all([
    studentClass
      ? db.execute({
          sql: `SELECT due_at, scoring_policy, is_required, note
                FROM exam_assignments
                WHERE exam_id = ? AND target_class = ? AND is_active = 1
                LIMIT 1`,
          args: [cleanExamId, studentClass],
        })
      : Promise.resolve({ rows: [] }),
    db.execute({
      sql: `SELECT reason FROM exam_exemptions WHERE exam_id = ? AND external_student_id = ? LIMIT 1`,
      args: [cleanExamId, extId],
    }),
    db.execute({
      sql: `SELECT a.id AS attempt_id, a.attempt_number, a.status, a.started_at, a.submitted_at, a.duration_seconds,
                   er.objective_score, er.essay_score, er.total_score, er.max_score, er.grading_status, er.completed_seconds
            FROM exam_attempts a
            LEFT JOIN exam_results er ON er.attempt_id = a.id
            WHERE a.student_id = ? AND a.exam_id = ?
            ORDER BY COALESCE(a.submitted_at, a.started_at) DESC`,
      args: [studentId, cleanExamId],
    }),
  ]);

  const asg = assignRes.rows[0];
  const isAssigned = Boolean(asg);
  const dueAt = asg?.due_at ? String(asg.due_at) : null;
  const isExempt = exemptRes.rows.length > 0;
  const scoringPolicy: ScoringPolicy = asg
    ? String(asg.scoring_policy || '') === 'latest'
      ? 'latest'
      : String(asg.scoring_policy || '') === 'first'
      ? 'first'
      : 'highest'
    : allowRetake
    ? 'highest'
    : 'first';

  const submittedRows = myAttemptsRes.rows.filter((r) => String(r.status) !== 'in_progress');
  const hasInProgress = myAttemptsRes.rows.some((r) => String(r.status) === 'in_progress');
  const hasSubmission = submittedRows.length > 0;

  // Determine exact status
  let statusCode: ExamItemStatusCode = 'practice';
  let statusLabel = 'Tự luyện';
  if (isExempt) {
    statusCode = 'exempt';
    statusLabel = 'Được miễn';
  } else if (hasSubmission && !isReleased) {
    statusCode = 'pending_release';
    statusLabel = 'Chờ kết quả';
  } else if (hasSubmission && isReleased) {
    statusCode = 'done';
    statusLabel = 'Đã làm';
  } else if (hasInProgress) {
    statusCode = 'in_progress';
    statusLabel = 'Đang làm';
  } else if (isWindowLocked) {
    statusCode = 'locked';
    statusLabel = 'Đã khóa';
  } else if (dueAt && dueAt < nowIso) {
    statusCode = 'overdue';
    statusLabel = 'Quá hạn';
  } else if (isAssigned) {
    statusCode = 'not_started';
    statusLabel = 'Chưa làm';
  }

  const baseInfo = {
    examId: cleanExamId,
    examCode: String(exRow.exam_code || ''),
    title: String(exRow.title || ''),
    grade: examGrade,
    gradeLabel: formatGradeLabel(examGrade),
    contentCategory: String(exRow.content_category || 'unclassified') as ContentCategory,
    periodicTerm: exRow.periodic_term ? (String(exRow.periodic_term) as PeriodicTerm) : null,
    periodicTermLabel: exRow.periodic_term
      ? PERIODIC_TERM_LABELS[String(exRow.periodic_term) as PeriodicTerm] || String(exRow.periodic_term)
      : null,
    chapterName: exRow.chapter_name ? String(exRow.chapter_name) : null,
    lessonName: exRow.lesson_name ? String(exRow.lesson_name) : null,
    durationMinutes: Number(exRow.duration_minutes || 60),
    questionCount: Number(exRow.active_question_count || 0),
    maxScore: Number(Number(exRow.version_total_points || 10).toFixed(2)),
    allowRetake,
    scoringPolicy,
    isAssigned,
    dueAt,
    isExempt,
    exemptReason: exemptRes.rows[0]?.reason ? String(exemptRes.rows[0].reason) : null,
    scoreReleased: isReleased,
    statusCode,
    statusLabel,
    attemptCount: submittedRows.length,
    hasInProgress,
    canStart: !isWindowLocked && !isExempt && (!hasSubmission || allowRetake || hasInProgress),
  };

  // Case A: Not yet submitted OR scores not released -> NEVER return fake scores, answer stats, or rankings!
  if (!hasSubmission || !isReleased) {
    const redactedAttempts = hasSubmission
      ? submittedRows.map((r) => ({
          attemptId: String(r.attempt_id),
          attemptNumber: Number(r.attempt_number || 1),
          submittedAt: String(r.submitted_at || r.started_at || ''),
          completedSeconds: Number(r.completed_seconds || r.duration_seconds || 0),
          scoreReleased: false,
          scaled10: null,
          totalScore: null,
          maxScore: null,
        }))
      : [];

    const waitingMsg = hasSubmission
      ? 'Bài làm đã được ghi nhận và đang chờ giáo viên công bố điểm.'
      : 'Chưa có bài nộp.';

    return {
      exam: baseInfo,
      officialResult: null,
      attempts: redactedAttempts,
      classRank: hasSubmission
        ? {
            rank: null,
            totalEligible: 0,
            tier: null,
            tierLabel: null,
            displayRank: '',
            tentative: false,
            smallGroup: true,
            insufficientData: true,
            message: 'Điểm chưa công bố nên chưa hiển thị thứ hạng.',
            updatedAt: nowIso,
          }
        : null,
      gradeRank: null,
      notice: waitingMsg,
    };
  }

  // Case B: Submitted AND scores are officially released
  const mappedAttempts = submittedRows.map((r) => {
    const total = Number(r.total_score || 0);
    const max = Number(r.max_score || 10) || 10;
    return {
      attemptId: String(r.attempt_id),
      examId: cleanExamId,
      examCode: baseInfo.examCode,
      examTitle: baseInfo.title,
      studentId,
      versionNumber: 1,
      attemptNumber: Number(r.attempt_number || 1),
      status: String(r.status),
      startedAt: String(r.started_at || ''),
      submittedAt: String(r.submitted_at || r.started_at || ''),
      objectiveScore: Number(r.objective_score || 0),
      essayScore: Number(r.essay_score || 0),
      totalScore: Number(total.toFixed(2)),
      maxScore: Number(max.toFixed(2)),
      scaled10: toScaled10(total, max),
      gradingStatus: String(r.grading_status || 'auto_graded'),
      completedSeconds: Number(r.completed_seconds || r.duration_seconds || 0),
    };
  });

  const official = pickOfficialAttemptByPolicy(mappedAttempts, scoringPolicy) || mappedAttempts[0];

  // Fetch correct/wrong breakdown & teacher comments for official attempt ONLY (no answer keys leaked unless exam allows!)
  const ansStatsRes = await db.execute({
    sql: `SELECT is_correct, teacher_comment
          FROM attempt_answers
          WHERE attempt_id = ?`,
    args: [official.attemptId],
  });

  let correctCount = 0;
  let wrongCount = 0;
  let ungradedCount = 0;
  const teacherComments: string[] = [];
  for (const ar of ansStatsRes.rows) {
    if (ar.is_correct === 1 || ar.is_correct === '1') correctCount++;
    else if (ar.is_correct === 0 || ar.is_correct === '0') wrongCount++;
    else ungradedCount++;
    if (ar.teacher_comment) {
      const c = String(ar.teacher_comment).trim();
      if (c) teacherComments.push(c);
    }
  }

  // Compute Per-Exam Class Rank & Grade Rank (center-linked students ONLY, same examId, released scores ONLY, competition ties 1-2-2-4)
  const peerExamRes = await db.execute({
    sql: `SELECT a.id AS attempt_id, a.student_id, a.submitted_at, a.started_at,
                 s.class_name AS student_class_name,
                 er.total_score, er.max_score
          FROM exam_attempts a
          JOIN students s ON s.id = a.student_id
          JOIN exam_results er ON er.attempt_id = a.id
          WHERE s.external_student_id IS NOT NULL
            AND a.exam_id = ?
            AND a.status != 'in_progress'`,
    args: [cleanExamId],
  });

  const byStudent = new Map<
    string,
    {
      className: string;
      grade: string;
      attempts: Array<{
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
      }>;
    }
  >();

  for (const pr of peerExamRes.rows) {
    const sid = String(pr.student_id);
    const sClass = normalizeClassCode(String(pr.student_class_name || ''));
    const sGrade = extractGradeFromClassName(sClass);
    const total = Number(pr.total_score || 0);
    const max = Number(pr.max_score || 10) || 10;

    let bucket = byStudent.get(sid);
    if (!bucket) {
      bucket = { className: sClass, grade: sGrade, attempts: [] };
      byStudent.set(sid, bucket);
    }
    bucket.attempts.push({
      attemptId: String(pr.attempt_id),
      examId: cleanExamId,
      examCode: baseInfo.examCode,
      examTitle: baseInfo.title,
      studentId: sid,
      versionNumber: 1,
      attemptNumber: 1,
      status: 'submitted',
      startedAt: String(pr.started_at || ''),
      submittedAt: String(pr.submitted_at || pr.started_at || ''),
      objectiveScore: 0,
      essayScore: 0,
      totalScore: total,
      maxScore: max,
      scaled10: toScaled10(total, max),
      gradingStatus: 'auto_graded',
      completedSeconds: 0,
    });
  }

  const classEntries: Array<{ studentId: string; score: number }> = [];
  const gradeEntries: Array<{ studentId: string; score: number }> = [];
  const rankGrade = examGrade || targetGrade;

  for (const [sid, bucket] of byStudent.entries()) {
    const chosen = pickOfficialAttemptByPolicy(bucket.attempts, scoringPolicy);
    if (!chosen) continue;
    if (studentClass && bucket.className === studentClass) {
      classEntries.push({ studentId: sid, score: chosen.scaled10 });
    }
    if (rankGrade && isPeerInExamGradeCohort(bucket.grade, examGrade, targetGrade)) {
      gradeEntries.push({ studentId: sid, score: chosen.scaled10 });
    }
  }

  const classRank = computeCompetitionRank(classEntries, studentId, nowIso, {
    basis: `class_${studentClass}`,
  });
  const gradeRank = computeCompetitionRank(gradeEntries, studentId, nowIso, {
    basis: `grade_${rankGrade}`,
  });

  return {
    exam: baseInfo,
    officialResult: {
      attemptId: official.attemptId,
      attemptNumber: official.attemptNumber,
      submittedAt: official.submittedAt,
      completedSeconds: official.completedSeconds,
      objectiveScore: official.objectiveScore,
      essayScore: official.essayScore,
      totalScore: official.totalScore,
      maxScore: official.maxScore,
      scaled10: official.scaled10,
      gradingStatus: official.gradingStatus,
      correctCount,
      wrongCount,
      ungradedCount,
      teacherComments,
    },
    attempts: mappedAttempts.map((a) => ({
      attemptId: a.attemptId,
      attemptNumber: a.attemptNumber,
      submittedAt: a.submittedAt,
      completedSeconds: a.completedSeconds,
      scoreReleased: true,
      scaled10: a.scaled10,
      totalScore: a.totalScore,
      maxScore: a.maxScore,
      gradingStatus: a.gradingStatus,
      isOfficial: a.attemptId === official.attemptId,
    })),
    classRank,
    gradeRank,
    notice: null,
  };
}
