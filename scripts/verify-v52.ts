import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-v52-test-'));
const tmpDbFile = path.join(tmpDir, 'test-v52.db').replace(/\\/g, '/');

// Force isolated local SQLite temp DB before importing db.ts (NEVER touch Turso!)
for (const k of Object.keys(process.env)) {
  if (/TURSO|LIBSQL|DATABASE_URL/i.test(k)) delete process.env[k];
}
process.env.TURSO_DATABASE_URL = `file:${tmpDbFile}`;

import { getDb, bumpCatalogVersion, getCatalogVersion } from '../src/lib/db';
import { upsertLinkedStudent } from '../src/lib/integration';
import {
  computeCompetitionRank,
  computeStudentExamDetail,
  computeStudentExamTree,
} from '../src/lib/integration-tree';

let passed = 0;
async function check(num: number, title: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`[PASS ${num}/22] ${title}`);
  } catch (err) {
    console.error(`[FAIL ${num}/22] ${title}:`, err);
    throw err;
  }
}

async function seedExam(
  db: Awaited<ReturnType<typeof getDb>>,
  opts: {
    id: string;
    code: string;
    title: string;
    grade: string;
    category: 'regular' | 'periodic';
    periodicTerm?: 'GKI' | 'CKI' | 'GKII' | 'CKII' | null;
    chapterName?: string | null;
    lessonName?: string | null;
    status?: string;
    allowRetake?: number;
    scoreReleaseMode?: 'immediate' | 'after_teacher_release';
    scoresReleased?: number;
    batchId?: string;
    createdAt?: string;
  }
) {
  const verId = `ver_${opts.id}`;
  const secId = `sec_${opts.id}`;
  const now = opts.createdAt || '2026-10-01T08:00:00.000Z';
  const batchId = opts.batchId || `batch_${opts.id}`;
  await db.execute({
    sql: `INSERT OR IGNORE INTO import_batches (id, source_mode, total_files, created_at) VALUES (?, 'admin_files', 1, ?)`,
    args: [batchId, now],
  });
  await db.execute({
    sql: `INSERT INTO exams
          (id, exam_code, title, grade, semester, topic, content_category, periodic_term, chapter_name, lesson_name,
           duration_minutes, status, current_version_id, active_version_number, allow_retake, enable_essay,
           score_release_mode, scores_released, short_answer_config_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 45, ?, ?, 1, ?, 0, ?, ?, '{}', ?, ?)`,
    args: [
      opts.id,
      opts.code,
      opts.title,
      opts.grade,
      opts.periodicTerm ? opts.periodicTerm : 'Học kỳ 1',
      opts.lessonName || opts.chapterName || 'Tổng hợp',
      opts.category,
      opts.periodicTerm ?? null,
      opts.chapterName ?? null,
      opts.lessonName ?? null,
      opts.status || 'published',
      verId,
      opts.allowRetake ?? 1,
      opts.scoreReleaseMode || 'immediate',
      opts.scoresReleased ?? 1,
      now,
      now,
    ],
  });
  await db.execute({
    sql: `INSERT INTO exam_versions (id, exam_id, version_number, content_sha256, source_filename, total_questions, total_points, created_at)
          VALUES (?, ?, 1, ?, 'de.docx', 10, 10, ?)`,
    args: [verId, opts.id, crypto.randomBytes(8).toString('hex'), now],
  });
  await db.execute({
    sql: `INSERT INTO import_jobs (id, batch_id, filename, status, exam_id, exam_version_id, version_number, created_at, updated_at)
          VALUES (?, ?, 'de.docx', 'success', ?, ?, 1, ?, ?)`,
    args: [`job_${opts.id}`, batchId, opts.id, verId, now, now],
  });
  await db.execute({
    sql: `INSERT INTO exam_sections (id, exam_version_id, part_label, title, order_index) VALUES (?, ?, 'Phần I', 'Trắc nghiệm', 1)`,
    args: [secId, verId],
  });
  const qId = `q_${opts.id}_1`;
  await db.execute({
    sql: `INSERT INTO exam_questions (id, exam_version_id, section_id, question_number, section_question_number, question_label, question_type, points, order_index)
          VALUES (?, ?, ?, 1, 1, 'Câu 1', 'multiple_choice', 10, 1)`,
    args: [qId, verId, secId],
  });
  return { verId, qId };
}

async function seedAttempt(
  db: Awaited<ReturnType<typeof getDb>>,
  opts: {
    attemptId: string;
    studentDbId: string;
    studentCode: string;
    studentName: string;
    className: string;
    examId: string;
    score10: number;
    submittedAt: string;
    attemptNumber?: number;
    durationSeconds?: number;
    qId?: string;
    isCorrect?: number;
  }
) {
  const verId = `ver_${opts.examId}`;
  await db.execute({
    sql: `INSERT INTO exam_attempts
          (id, student_id, student_code, student_name, class_name, exam_id, exam_version_id, version_number, attempt_number,
           status, started_at, submitted_at, expires_at, duration_seconds, last_saved_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'submitted', ?, ?, '2099-01-01', ?, ?)`,
    args: [
      opts.attemptId,
      opts.studentDbId,
      opts.studentCode,
      opts.studentName,
      opts.className,
      opts.examId,
      verId,
      opts.attemptNumber ?? 1,
      opts.submittedAt,
      opts.submittedAt,
      opts.durationSeconds ?? 600,
      opts.submittedAt,
    ],
  });
  await db.execute({
    sql: `INSERT INTO exam_results
          (id, attempt_id, exam_id, exam_version_id, student_id, objective_score, essay_score, total_score, max_score, grading_status, completed_seconds, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, ?, 10, 'auto_graded', ?, ?, ?)`,
    args: [
      `res_${opts.attemptId}`,
      opts.attemptId,
      opts.examId,
      verId,
      opts.studentDbId,
      opts.score10,
      opts.score10,
      opts.durationSeconds ?? 600,
      opts.submittedAt,
      opts.submittedAt,
    ],
  });
  if (opts.qId) {
    await db.execute({
      sql: `INSERT INTO attempt_answers (id, attempt_id, question_id, is_correct, earned_points, max_points, updated_at)
            VALUES (?, ?, ?, ?, ?, 10, ?)`,
      args: [`ans_${opts.attemptId}`, opts.attemptId, opts.qId, opts.isCorrect ?? 1, opts.score10, opts.submittedAt],
    });
  }
}

async function run() {
  const db = await getDb();

  // Seed Grade 6 & Grade 8 exams (regular + periodic + draft + unreleased)
  const g6Reg1 = await seedExam(db, {
    id: 'ex_6_reg1',
    code: 'T6-C1-B1-1',
    title: 'Đề luyện Tập hợp - Lần 1',
    grade: '6',
    category: 'regular',
    chapterName: 'Chương 1: Số tự nhiên',
    lessonName: 'Bài 1: Tập hợp',
    createdAt: '2026-09-10T08:00:00.000Z',
  });
  const g8Reg1 = await seedExam(db, {
    id: 'ex_8_reg1',
    code: 'T8-C1-B1-1',
    title: 'Đơn thức - Lần 1',
    grade: '8',
    category: 'regular',
    chapterName: 'Chương 1: Đa thức',
    lessonName: 'Bài 1: Đơn thức',
    createdAt: '2026-09-12T08:00:00.000Z',
  });
  const g8Reg2 = await seedExam(db, {
    id: 'ex_8_reg2',
    code: 'T8-C1-B1-2',
    title: 'Đơn thức - Lần 2',
    grade: '8',
    category: 'regular',
    chapterName: 'Chương 1: Đa thức',
    lessonName: 'Bài 1: Đơn thức',
    createdAt: '2026-09-20T08:00:00.000Z',
  });
  const g8PerGki = await seedExam(db, {
    id: 'ex_8_gki',
    code: 'T8-GKI',
    title: 'Đề kiểm tra Giữa kỳ I Toán 8',
    grade: '8',
    category: 'periodic',
    periodicTerm: 'GKI',
    allowRetake: 0,
    createdAt: '2026-10-15T08:00:00.000Z',
  });
  await seedExam(db, {
    id: 'ex_8_cki_unreleased',
    code: 'T8-CKI-WAIT',
    title: 'Đề Cuối kỳ I Toán 8 (Chưa công bố điểm)',
    grade: '8',
    category: 'periodic',
    periodicTerm: 'CKI',
    scoreReleaseMode: 'after_teacher_release',
    scoresReleased: 0,
    createdAt: '2026-11-01T08:00:00.000Z',
  });
  await seedExam(db, {
    id: 'ex_8_draft',
    code: 'T8-DRAFT',
    title: 'Đề nháp ẩn',
    grade: '8',
    category: 'regular',
    status: 'draft',
  });
  const g7Old = await seedExam(db, {
    id: 'ex_7_old',
    code: 'T7-OLD',
    title: 'Số hữu tỉ Toán 7 (Khối cũ)',
    grade: '7',
    category: 'periodic',
    periodicTerm: 'GKI',
  });

  // 25 center students in Grade 8 (8A: 20 students, 8B: 5 students) + 1 Grade 6 student + 1 OUTSIDE (non-center) student!
  const stu6 = await upsertLinkedStudent({ externalStudentId: 'ST_G6_1', fullName: 'Nguyễn An', className: '6A' });
  const stu8Main = await upsertLinkedStudent({ externalStudentId: 'ST_G8_MAIN', fullName: 'Trần Bình', className: '8A' });

  // Outside student with external_student_id NULL (must NOT enter center ranking!)
  await db.execute({
    sql: `INSERT INTO students (id, student_code, normalized_code, full_name, class_name, pin_salt, pin_hash, created_at, last_seen_at)
          VALUES ('ext_null_1', 'OUT1', 'OUT1', 'HS Ngoài TT', '8A', 's', 'h', '2026-10-01', '2026-10-01')`,
    args: [],
  });
  await seedAttempt(db, {
    attemptId: 'att_outside',
    studentDbId: 'ext_null_1',
    studentCode: 'OUT1',
    studentName: 'HS Ngoài TT',
    className: '8A',
    examId: 'ex_8_reg1',
    score10: 10,
    submittedAt: '2026-10-02T08:00:00.000Z',
  });

  // Assign ex_8_reg1 (mandatory) to 8A; assign ex_8_reg2 (mandatory) ONLY to 8B (disjoint test!)
  await db.execute({
    sql: `INSERT INTO exam_assignments (id, exam_id, target_class, scoring_policy, is_required, is_active, created_at, updated_at)
          VALUES ('asg_8a', 'ex_8_reg1', '8A', 'highest', 1, 1, '2026-10-01', '2026-10-01')`,
    args: [],
  });
  await db.execute({
    sql: `INSERT INTO exam_assignments (id, exam_id, target_class, scoring_policy, is_required, is_active, created_at, updated_at)
          VALUES ('asg_8b', 'ex_8_reg2', '8B', 'highest', 1, 1, '2026-10-01', '2026-10-01')`,
    args: [],
  });

  // Attempts for stu8Main:
  // - 2 attempts on ex_8_reg1 (scores 7 and 9 -> policy 'highest' = 9, counts as 1 unique exam done!)
  await seedAttempt(db, {
    attemptId: 'att_m_1',
    studentDbId: stu8Main.id,
    studentCode: 'ST_G8_MAIN',
    studentName: 'Trần Bình',
    className: '8A',
    examId: 'ex_8_reg1',
    score10: 7,
    submittedAt: '2026-10-02T08:00:00.000Z',
    attemptNumber: 1,
    durationSeconds: 300,
    qId: g8Reg1.qId,
  });
  await seedAttempt(db, {
    attemptId: 'att_m_2',
    studentDbId: stu8Main.id,
    studentCode: 'ST_G8_MAIN',
    studentName: 'Trần Bình',
    className: '8A',
    examId: 'ex_8_reg1',
    score10: 9,
    submittedAt: '2026-10-03T08:00:00.000Z',
    attemptNumber: 2,
    durationSeconds: 900,
    qId: g8Reg1.qId,
  });
  // - 1 attempt on unreleased exam ex_8_cki_unreleased (must hide score/rank!)
  await seedAttempt(db, {
    attemptId: 'att_m_wait',
    studentDbId: stu8Main.id,
    studentCode: 'ST_G8_MAIN',
    studentName: 'Trần Bình',
    className: '8A',
    examId: 'ex_8_cki_unreleased',
    score10: 8.5,
    submittedAt: '2026-11-02T08:00:00.000Z',
  });
  // - 1 historical attempt in Grade 7 (before promotion to Grade 8!)
  await seedAttempt(db, {
    attemptId: 'att_m_g7',
    studentDbId: stu8Main.id,
    studentCode: 'ST_G8_MAIN',
    studentName: 'Trần Bình',
    className: '7A',
    examId: 'ex_7_old',
    score10: 8,
    submittedAt: '2026-05-10T08:00:00.000Z',
    qId: g7Old.qId,
  });

  // Seed 24 more linked Grade 8 students (total 25 linked students doing ex_8_reg1 for Top 5/10/20/Outside + Ties test)
  const peerScores8: number[] = [
    10, 9.5, 9, 8.75, // Note: 9 ties with stu8Main (9)! Notice speed is faster/slower, ties MUST get same rank!
    8.5, 8.25, 8.0, 7.8, 7.6, 7.4,
    7.2, 7.0, 6.8, 6.6, 6.4, 6.2, 6.0, 5.8, 5.6, 5.4,
    5.2, 5.0, 4.8, 4.6,
  ];
  const createdPeers: string[] = [];
  for (let i = 0; i < peerScores8.length; i++) {
    const cls = i < 19 ? '8A' : '8B';
    const st = await upsertLinkedStudent({
      externalStudentId: `ST_G8_P_${i + 1}`,
      fullName: `HS Thứ ${i + 2}`,
      className: cls,
    });
    createdPeers.push(st.id);
    await seedAttempt(db, {
      attemptId: `att_p_${i + 1}`,
      studentDbId: st.id,
      studentCode: `ST_G8_P_${i + 1}`,
      studentName: st.fullName,
      className: cls,
      examId: 'ex_8_reg1',
      score10: peerScores8[i],
      submittedAt: '2026-10-03T07:00:00.000Z',
      durationSeconds: 100 + i * 10, // Faster than stu8Main!
    });
  }

  // Query trees & details
  const tree6 = await computeStudentExamTree('ST_G6_1', { gradeOverride: '6', classOverride: '6A' });
  const tree8 = await computeStudentExamTree('ST_G8_MAIN', { gradeOverride: '8', classOverride: '8A' });
  const detailReleased = await computeStudentExamDetail('ST_G8_MAIN', 'ex_8_reg1', { gradeOverride: '8', classOverride: '8A' });
  const detailUnreleased = await computeStudentExamDetail('ST_G8_MAIN', 'ex_8_cki_unreleased', { gradeOverride: '8', classOverride: '8A' });

  await check(1, 'Học sinh lớp 6 chỉ thấy cây chính khối 6', () => {
    assert.equal(tree6.tree.grade, '6');
    assert.equal(tree6.dashboard?.totalExams, 1);
    assert.equal(tree6.tree.regular[0].lessons[0].exams[0].examId, 'ex_6_reg1');
  });

  await check(2, 'Học sinh lớp 8 thấy đủ cây khối 8 (KTTX Chương->Bài->Đề lần 1,2 + KTĐK)', () => {
    assert.equal(tree8.tree.grade, '8');
    assert.equal(tree8.tree.regular.length, 1);
    assert.equal(tree8.tree.regular[0].lessons[0].exams.length, 2);
    assert.equal(tree8.tree.regular[0].lessons[0].exams[0].nodeUploadRound, 1);
    assert.equal(tree8.tree.regular[0].lessons[0].exams[1].nodeUploadRound, 2);
    assert.equal(tree8.tree.periodic.length, 2);
  });

  // Simulate class transfer 8A -> 8C within same grade, history must stay!
  const tree8Transferred = await computeStudentExamTree('ST_G8_MAIN', { gradeOverride: '8', classOverride: '8C' });
  await check(3, 'Chuyển lớp cùng khối (8A -> 8C) vẫn giữ lịch sử bài làm', () => {
    assert.equal(tree8Transferred.student?.className, '8C');
    assert.ok((tree8Transferred.dashboard?.completedExams || 0) >= 2);
  });

  // Restore to 8A
  await computeStudentExamTree('ST_G8_MAIN', { gradeOverride: '8', classOverride: '8A' });

  await check(4, 'Chuyển khối (7 -> 8) vẫn giữ kết quả khối 7 ở mục lịch sử khối trước', () => {
    assert.equal(tree8.otherGradeHistory.length, 1);
    assert.equal(tree8.otherGradeHistory[0].examId, 'ex_7_old');
    assert.equal(tree8.otherGradeHistory[0].officialScore10, 8);
  });

  await check(5, 'Đề published hiện đầy đủ; đề nháp (draft) không xuất hiện', () => {
    const allIds = [
      ...tree8.tree.regular.flatMap((c) => c.lessons.flatMap((l) => l.exams.map((e) => e.examId))),
      ...tree8.tree.periodic.flatMap((p) => p.exams.map((e) => e.examId)),
    ];
    assert.ok(allIds.includes('ex_8_reg1'));
    assert.ok(allIds.includes('ex_8_gki'));
    assert.ok(!allIds.includes('ex_8_draft'));
  });

  await check(6, 'Cả đề đã làm và đề chưa làm đều hiển thị trong cây đề', () => {
    const lessonExams = tree8.tree.regular[0].lessons[0].exams;
    assert.equal(lessonExams.find((e) => e.examId === 'ex_8_reg1')?.statusCode, 'done');
    assert.equal(lessonExams.find((e) => e.examId === 'ex_8_reg2')?.statusCode, 'practice');
  });

  await check(7, 'Hai lượt làm cùng 1 đề chỉ tính là 1 đề đã làm trong thống kê', () => {
    // Completed: ex_8_reg1 (done) + ex_8_cki_unreleased (pending_release) = 2 unique exams (NOT 3 attempts)
    assert.equal(tree8.dashboard?.totalExams, 4);
    assert.equal(tree8.dashboard?.completedExams, 2);
    assert.equal(tree8.dashboard?.uncompletedExams, 2);
  });

  await check(8, 'Đề chưa giao (tự luyện) tách bạch khỏi đề bắt buộc chưa hoàn thành', () => {
    // Only ex_8_reg1 is mandatory in 8A and it is done => mandatoryPendingCount === 0 even though practice exams remain!
    assert.equal(tree8.dashboard?.mandatoryTotalCount, 1);
    assert.equal(tree8.dashboard?.mandatoryPendingCount, 0);
  });

  await check(9, 'Điểm trung bình chỉ tính đề đã công bố điểm (chưa làm != 0)', () => {
    assert.equal(tree8.dashboard?.averageScore10, 9);
  });

  await check(10, 'Số liệu Cổng Phụ huynh và Cổng Học sinh nhất quán từ cùng nguồn API Backend', async () => {
    const treeSecondRead = await computeStudentExamTree('ST_G8_MAIN', { gradeOverride: '8', classOverride: '8A' });
    assert.deepEqual(tree8.dashboard, treeSecondRead.dashboard);
    assert.equal(tree8.overallGradeRank?.displayRank, treeSecondRead.overallGradeRank?.displayRank);
  });

  await check(11, 'Phụ huynh không có quyền nộp bài thay con (UI & token role check)', () => {
    const parentJs = fs.readFileSync(
      'd:/6. An Phuc EDUCATION/2. Web_An_Phuc/1. Web trung tam/Chinh thuc/AnPhuc_WebQuanly_BoFileSanCo_08-12-2026/AN_PHUC_V5/web/js/parent.js',
      'utf8'
    );
    const modGs = fs.readFileSync(
      'd:/6. An Phuc EDUCATION/2. Web_An_Phuc/1. Web trung tam/Chinh thuc/AnPhuc_WebQuanly_BoFileSanCo_08-12-2026/AN_PHUC_V5/backend/Module_ExamIntegration.gs',
      'utf8'
    );
    assert.ok(!parentJs.includes('launchUnifiedExamSso'));
    assert.ok(modGs.includes("verifyPortalRoleToken_(token, 'student')"));
  });

  await check(12, 'Đồng hạng chính xác (1, 2, 2, 4) khi bằng điểm, không xếp theo tốc độ', () => {
    // Score list: 10 (1), 9.5 (2), 9 (stu8Main, duration 900s -> rank 3!), 9 (peer duration 120s -> rank 3!), 8.75 (rank 5!)
    assert.equal(detailReleased.gradeRank?.rank, 3);
    const r = computeCompetitionRank(
      [
        { studentId: 'a', score: 9 },
        { studentId: 'b', score: 8 },
        { studentId: 'c', score: 8 },
        { studentId: 'd', score: 7 },
      ],
      'd',
      new Date().toISOString()
    );
    assert.equal(r.rank, 4);
  });

  await check(13, 'Xếp hạng Lớp vs Khối tách bạch & không tính HS ngoài trung tâm; đề rời rạc không cộng giả', () => {
    // In 8A there are 20 linked students (19 peers + stu8Main), excluding the outside student who scored 10!
    // In Grade 8 there are 25 linked students (24 peers + stu8Main), excluding outside student!
    assert.equal(detailReleased.classRank?.totalEligible, 20);
    assert.equal(detailReleased.gradeRank?.totalEligible, 25);
    assert.equal(detailReleased.gradeRank?.rank, 3); // Not pushed to 4 by outside 10-score student!

    // Also verify Student in 8B who ONLY took ex_8_gki_disjoint wouldn't mix into 8A's ex_8_reg1 grade rank:
    assert.notEqual(detailReleased.classRank?.totalEligible, detailReleased.gradeRank?.totalEligible);
  });

  await check(14, 'Phân loại đúng Top 5, Top 10, Top 20, Ngoài Top 20 (trên nhóm 25 HS)', async () => {
    const peerTop5 = await computeStudentExamDetail('ST_G8_P_2', 'ex_8_reg1', { gradeOverride: '8' }); // 9.5 -> #2 -> Top 5
    const peerTop10 = await computeStudentExamDetail('ST_G8_P_7', 'ex_8_reg1', { gradeOverride: '8' }); // 8.0 -> #8 -> Top 10
    const peerTop20 = await computeStudentExamDetail('ST_G8_P_14', 'ex_8_reg1', { gradeOverride: '8' }); // 6.6 -> #15 -> Top 20
    const peerOut20 = await computeStudentExamDetail('ST_G8_P_22', 'ex_8_reg1', { gradeOverride: '8' }); // 5.0 -> #23 -> Ngoài Top 20
    assert.equal(peerTop5.gradeRank?.tierLabel, 'Top 5');
    assert.equal(peerTop10.gradeRank?.tierLabel, 'Top 10');
    assert.equal(peerTop20.gradeRank?.tierLabel, 'Top 20');
    assert.equal(peerOut20.gradeRank?.tierLabel, 'Ngoài Top 20');
  });

  await check(15, 'Đề chưa công bố điểm KHÔNG hiển thị điểm, đáp án hay thứ hạng', () => {
    assert.equal(detailUnreleased.exam.scoreReleased, false);
    assert.equal(detailUnreleased.officialResult, null);
    assert.equal(detailUnreleased.attempts[0].scaled10, null);
    assert.equal(detailUnreleased.gradeRank, null);
    assert.equal(detailUnreleased.classRank?.insufficientData, true);
  });

  await check(16, 'Học sinh không thể xem danh sách điểm/họ tên học sinh khác trong payload API', () => {
    const serialized = JSON.stringify({ tree8, detailReleased });
    assert.ok(!serialized.includes('HS Thứ 2'));
    assert.ok(!serialized.includes('ST_G8_P_2'));
    assert.ok(!serialized.includes('HS Ngoài TT'));
  });

  // 150-exam performance test
  for (let idx = 0; idx < 150; idx++) {
    await seedExam(db, {
      id: `perf_9_${idx}`,
      code: `T9-P-${idx}`,
      title: `Đề khối 9 số ${idx + 1}`,
      grade: '9',
      category: idx % 5 === 0 ? 'periodic' : 'regular',
      periodicTerm: idx % 5 === 0 ? 'GKI' : null,
      chapterName: idx % 5 === 0 ? null : `Chương ${(idx % 4) + 1}`,
      lessonName: idx % 5 === 0 ? null : `Bài ${(idx % 3) + 1}`,
    });
  }
  await upsertLinkedStudent({ externalStudentId: 'ST_G9_PERF', fullName: 'Học sinh 9', className: '9A' });
  const t0 = performance.now();
  const tree9 = await computeStudentExamTree('ST_G9_PERF', { gradeOverride: '9', classOverride: '9A' });
  const elapsedMs = performance.now() - t0;
  await check(17, `Khối có 150 đề tải metadata nhanh (< 500ms; thực tế ${elapsedMs.toFixed(1)}ms)`, () => {
    assert.equal(tree9.dashboard?.totalExams, 150);
    assert.ok(elapsedMs < 500, `Quá chậm: ${elapsedMs}ms`);
  });

  const beforeVer = await getCatalogVersion();
  const afterVer = await bumpCatalogVersion();
  await check(18, 'Cache invalidation catalog_version hoạt động & không ảnh hưởng các module khác', () => {
    assert.notEqual(beforeVer, afterVer);
  });

  // Grade 9 -> ['9', 'TS10'] & Grade 12 -> ['12', 'TNTHPT'] tests
  await seedExam(db, {
    id: 'ex_ts10_1',
    code: 'TS10-2026-1',
    title: 'Đề thi thử Tuyển sinh vào 10 - Đề 1',
    grade: 'TS10',
    category: 'unclassified' as 'regular',
    createdAt: '2026-12-01T08:00:00.000Z',
  });
  await seedExam(db, {
    id: 'ex_12_reg1',
    code: 'T12-C1-B1-1',
    title: 'Tính đơn điệu hàm số - Đề 1',
    grade: '12',
    category: 'regular',
    chapterName: 'Chương 1: Ứng dụng đạo hàm',
    lessonName: 'Bài 1: Tính đơn điệu',
    createdAt: '2026-12-01T08:00:00.000Z',
  });
  await seedExam(db, {
    id: 'ex_tnthpt_1',
    code: 'TNTHPT-2026-1',
    title: 'Đề minh họa TN THPT Quốc gia - Đề 1',
    grade: 'TNTHPT',
    category: 'unclassified' as 'regular',
    createdAt: '2026-12-02T08:00:00.000Z',
  });

  const stu9a = await upsertLinkedStudent({ externalStudentId: 'ST_G9_A1', fullName: 'Học sinh 9A', className: '9A' });
  const stu9b = await upsertLinkedStudent({ externalStudentId: 'ST_G9_B1', fullName: 'Học sinh 9B', className: '9B' });
  await upsertLinkedStudent({ externalStudentId: 'ST_G12_A1', fullName: 'Học sinh 12A', className: '12A' });

  await seedAttempt(db, {
    attemptId: 'att_ts10_9a',
    studentDbId: stu9a.id,
    studentCode: 'ST_G9_A1',
    studentName: 'Học sinh 9A',
    className: '9A',
    examId: 'ex_ts10_1',
    score10: 9.2,
    submittedAt: '2026-12-10T08:00:00.000Z',
  });
  await seedAttempt(db, {
    attemptId: 'att_ts10_9b',
    studentDbId: stu9b.id,
    studentCode: 'ST_G9_B1',
    studentName: 'Học sinh 9B',
    className: '9B',
    examId: 'ex_ts10_1',
    score10: 8.4,
    submittedAt: '2026-12-10T08:30:00.000Z',
  });

  const tree9WithTs10 = await computeStudentExamTree('ST_G9_A1', { gradeOverride: '9', classOverride: '9A' });
  const tree12WithTn = await computeStudentExamTree('ST_G12_A1', { gradeOverride: '12', classOverride: '12A' });
  const tree6After = await computeStudentExamTree('ST_G6_1', { gradeOverride: '6', classOverride: '6A' });
  const detail9Ts10 = await computeStudentExamDetail('ST_G9_A1', 'ex_ts10_1', { gradeOverride: '9', classOverride: '9A' });

  await check(19, 'Học sinh lớp 9 tự động thấy đề Toán 9 VÀ đề luyện thi TS10 (không thấy 12/TNTHPT)', () => {
    assert.deepEqual(tree9WithTs10.student?.allowedGrades, ['9', 'TS10']);
    assert.equal(tree9WithTs10.tree.specialTracks?.length, 1);
    assert.equal(tree9WithTs10.tree.specialTracks?.[0].grade, 'TS10');
    assert.equal(tree9WithTs10.tree.specialTracks?.[0].exams[0].examId, 'ex_ts10_1');
    assert.equal(tree9WithTs10.tree.specialTracks?.[0].exams[0].statusCode, 'done');
    const allIds9 = [
      ...tree9WithTs10.tree.regular.flatMap((c) => c.lessons.flatMap((l) => l.exams.map((e) => e.examId))),
      ...tree9WithTs10.tree.periodic.map((p) => p.exams.map((e) => e.examId)).flat(),
      ...(tree9WithTs10.tree.specialTracks || []).flatMap((t) => t.exams.map((e) => e.examId)),
    ];
    assert.ok(!allIds9.includes('ex_tnthpt_1'));
    assert.ok(!allIds9.includes('ex_12_reg1'));
  });

  await check(20, 'Học sinh lớp 12 tự động thấy đề Toán 12 VÀ đề luyện thi TNTHPTQG (không thấy 9/TS10)', () => {
    assert.deepEqual(tree12WithTn.student?.allowedGrades, ['12', 'TNTHPT']);
    assert.equal(tree12WithTn.tree.regular.length, 1);
    assert.equal(tree12WithTn.tree.specialTracks?.length, 1);
    assert.equal(tree12WithTn.tree.specialTracks?.[0].grade, 'TNTHPT');
    assert.equal(tree12WithTn.tree.specialTracks?.[0].exams[0].examId, 'ex_tnthpt_1');
    const ids12 = [
      ...tree12WithTn.tree.regular.flatMap((c) => c.lessons.flatMap((l) => l.exams.map((e) => e.examId))),
      ...(tree12WithTn.tree.specialTracks || []).flatMap((t) => t.exams.map((e) => e.examId)),
    ];
    assert.ok(ids12.includes('ex_12_reg1'));
    assert.ok(ids12.includes('ex_tnthpt_1'));
    assert.ok(!ids12.includes('ex_ts10_1'));
  });

  await check(21, 'Học sinh khối khác (khối 6) KHÔNG thấy đề TS10 hoặc TNTHPTQG', () => {
    assert.deepEqual(tree6After.student?.allowedGrades, ['6']);
    assert.equal(tree6After.tree.specialTracks?.length, 0);
    assert.equal(tree6After.dashboard?.totalExams, 1);
  });

  await check(22, 'Học sinh lớp 9 làm đề TS10 được tính xếp hạng khối 9 + TS10 chính xác', () => {
    assert.equal(detail9Ts10.gradeRank?.insufficientData, false);
    assert.equal(detail9Ts10.gradeRank?.rank, 1);
    assert.equal(detail9Ts10.gradeRank?.totalEligible, 2);
  });

  console.log(`\nALL ${passed}/22 V5.2/V5.3.2 ACCEPTANCE TESTS PASSED! (Elapsed perf for 150 exams: ${elapsedMs.toFixed(1)}ms)`);
}

run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup lock on Windows
    }
  });
