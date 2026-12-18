export type ExamStatus =
  | 'uploading'
  | 'processing'
  | 'needs_review'
  | 'draft'
  | 'published'
  | 'trashed'
  | 'archived'
  | 'failed';

export type ContentCategory = 'regular' | 'periodic' | 'unclassified';

export type PeriodicTerm = 'GKI' | 'CKI' | 'GKII' | 'CKII';

export const PERIODIC_TERM_LABELS: Record<PeriodicTerm, string> = {
  GKI: 'GKI — Giữa kỳ I',
  CKI: 'CKI — Cuối kỳ I',
  GKII: 'GKII — Giữa kỳ II',
  CKII: 'CKII — Cuối kỳ II',
};

export const ALL_GRADE_CODES = [
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  'TS10',
  'TNTHPT',
] as const;

export function formatGradeLabel(grade: string | null | undefined): string {
  const g = (grade || '').trim().toUpperCase();
  if (!g) return 'Chưa phân khối';
  if (g === 'TS10') return 'TS10';
  if (g === 'TNTHPT' || g === 'TNTHPTQG') return 'TNTHPTQG';
  return `Toán ${grade?.trim()}`;
}

export function formatGradeOptionLabel(grade: string): string {
  const g = grade.trim().toUpperCase();
  if (g === 'TS10') return 'TS10 (Tuyển sinh vào 10)';
  if (g === 'TNTHPT' || g === 'TNTHPTQG') return 'TNTHPTQG (Tốt nghiệp THPT Quốc gia)';
  return `Toán ${grade} (Khối ${grade})`;
}

export type QuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'short_answer'
  | 'essay'
  | 'unknown';

export type ScoreReleaseMode = 'immediate' | 'after_teacher_release';

export type ImportJobStatus =
  | 'queued'
  | 'processing'
  | 'success'
  | 'duplicate'
  | 'needs_review'
  | 'failed';

export type GradingStatus = 'auto_graded' | 'pending_essay' | 'fully_graded';

export interface ShortAnswerConfig {
  trimWhitespace: boolean;
  commaDotEquivalent: boolean;
  normalizeMinusSign: boolean;
  stripInternalSpacesInNumbers: boolean;
  allowFractionEquivalent: boolean;
  caseInsensitive: boolean;
}

export const DEFAULT_SHORT_ANSWER_CONFIG: ShortAnswerConfig = {
  trimWhitespace: true,
  commaDotEquivalent: true,
  normalizeMinusSign: true,
  stripInternalSpacesInNumbers: true,
  allowFractionEquivalent: false,
  caseInsensitive: false,
};

export interface TableCellData {
  blocks: ContentBlock[];
  colspan?: number;
  rowspan?: number;
  isHeader?: boolean;
}

export type ContentBlock =
  | {
      type: 'text';
      text: string;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      superscript?: boolean;
      subscript?: boolean;
    }
  | {
      type: 'formula';
      latex: string;
      displayMode?: boolean;
      assetId?: string;
      fallbackText?: string;
      needsReview?: boolean;
    }
  | {
      type: 'image';
      assetId: string;
      externalUrl?: string;
      alt?: string;
      caption?: string;
      width?: number;
      height?: number;
    }
  | {
      type: 'tikz';
      code: string;
      caption?: string;
      fallbackAssetId?: string;
    }
  | {
      type: 'table';
      rows: TableCellData[][];
    }
  | {
      type: 'line_break';
    };

export interface ChoiceItem {
  label: string; // 'A' | 'B' | 'C' | 'D'
  blocks: ContentBlock[];
}

export interface SubStatementItem {
  label: string; // 'a' | 'b' | 'c' | 'd'
  blocks: ContentBlock[];
}

export interface ParseWarning {
  code: string;
  severity: 'warning' | 'error';
  message: string;
  questionLabel?: string;
  assetId?: string;
}

export type LessonType = 'sgk' | 'review' | 'practice' | 'activity' | 'topic';

export interface CurriculumLesson {
  lessonId?: string; // Stable unique identifier e.g. 'M7-C01-B01'
  lessonCode: string; // e.g. 'B1', 'B20', 'LTC', 'BTCC', 'HDTN1'
  lessonName: string; // Exact SGK / PPCT title
  semester?: 1 | 2;
  weeks?: string; // e.g. 'Tuần 1' or 'Tuần 4-5'
  periods?: number;
  lessonType?: LessonType;
  isCustom?: boolean;
}

export interface CurriculumChapter {
  chapterId?: string; // Stable unique identifier e.g. 'M7-C01'
  chapterNumber: number;
  chapterName: string;
  semester?: 1 | 2 | 0; // 1 = HK1, 2 = HK2, 0 = Cả năm
  ppctVerified?: boolean;
  lessons: CurriculumLesson[];
}

export type CurriculumMap = Record<string, CurriculumChapter[]>;

export interface GradeCurriculumMeta {
  grade: string;
  curriculumId: string;
  title: string;
  bookSeries: string;
  schoolYear: string;
  ppctVerified: boolean;
  ppctStatusLabel: string;
  ppctSource: string;
  warningNote?: string;
}

export interface SystemSettings {
  autoPublishOnCleanImport: boolean;
  defaultScoreReleaseMode: ScoreReleaseMode;
  defaultAllowRetake: boolean;
  defaultEnableEssay: boolean;
  classList: string[];
  shortAnswerRules: ShortAnswerConfig;
}

export interface ExamClassification {
  subject: string;
  grade: string; // '6'..'12', 'TS10', 'TNTHPT' or '' if unclassified
  contentCategory: ContentCategory; // 'regular' | 'periodic' | 'unclassified'
  periodicTerm: PeriodicTerm | null; // 'GKI' | 'CKI' | 'GKII' | 'CKII' | null
  chapterName: string | null;
  lessonName: string | null;
  curriculumId?: string | null;
  chapterId?: string | null;
  lessonId?: string | null;
  scopeNote?: string | null;
}

export interface ExamSummary {
  id: string;
  examCode: string;
  title: string;
  subject: string;
  grade: string;
  semester: string;
  topic: string;
  contentCategory: ContentCategory;
  periodicTerm: PeriodicTerm | null;
  chapterName: string | null;
  lessonName: string | null;
  curriculumId?: string | null;
  chapterId?: string | null;
  lessonId?: string | null;
  scopeNote?: string | null;
  examInstructions?: string | null;
  durationMinutes: number;
  status: ExamStatus;
  deletedAt: string | null;
  currentVersionId: string | null;
  activeVersionNumber: number;
  allowRetake: boolean;
  scoreReleaseMode: ScoreReleaseMode;
  scoresReleased: boolean;
  openAt: string | null;
  closeAt: string | null;
  attemptCount: number;
  totalQuestions: number;
  totalPoints: number;
  hasEssay: boolean;
  enableEssay: boolean;
  warningCount: number;
  createdAt: string;
  updatedAt: string;
}
