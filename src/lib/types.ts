export type ExamStatus = 'draft' | 'needs_review' | 'published' | 'archived';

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
      alt?: string;
      caption?: string;
      width?: number;
      height?: number;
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

export interface SystemSettings {
  autoPublishOnCleanImport: boolean;
  defaultScoreReleaseMode: ScoreReleaseMode;
  defaultAllowRetake: boolean;
  defaultEnableEssay: boolean;
  classList: string[];
  shortAnswerRules: ShortAnswerConfig;
}

export interface ExamSummary {
  id: string;
  examCode: string;
  title: string;
  subject: string;
  grade: string;
  semester: string;
  topic: string;
  durationMinutes: number;
  status: ExamStatus;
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
