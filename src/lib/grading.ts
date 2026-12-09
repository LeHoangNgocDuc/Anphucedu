import {
  DEFAULT_SHORT_ANSWER_CONFIG,
  type QuestionType,
  type ShortAnswerConfig,
} from './types';

export function normalizeShortAnswer(
  raw: string | null | undefined,
  config: ShortAnswerConfig = DEFAULT_SHORT_ANSWER_CONFIG
): string {
  if (raw === null || raw === undefined) return '';
  let s = String(raw);
  if (config.trimWhitespace) {
    s = s.trim();
  }
  if (config.normalizeMinusSign) {
    s = s.replace(/[−–—]/g, '-');
    // Normalize "- 5" -> "-5" only when leading sign before digit
    s = s.replace(/^([+-])\s+(?=\d)/, '$1');
  }
  if (config.stripInternalSpacesInNumbers) {
    // Strip spaces separating digit groups e.g. "2 500 000" -> "2500000"
    s = s.replace(/(?<=\d)[\s\u00a0]+(?=\d)/g, '');
  }
  if (config.commaDotEquivalent) {
    s = s.replace(/,/g, '.');
  }
  if (config.caseInsensitive) {
    s = s.toLowerCase();
  }
  return s;
}

function tryParseExactRational(str: string): { num: bigint; den: bigint } | null {
  const clean = str.trim();
  // Integer
  if (/^[+-]?\d+$/.test(clean)) {
    return { num: BigInt(clean), den: 1n };
  }
  // Finite decimal e.g. 0.8 or -1.25
  const decMatch = clean.match(/^([+-]?)(\d+)\.(\d+)$/);
  if (decMatch) {
    const sign = decMatch[1] === '-' ? -1n : 1n;
    const whole = decMatch[2];
    const frac = decMatch[3];
    const den = 10n ** BigInt(frac.length);
    const num = sign * (BigInt(whole) * den + BigInt(frac));
    return reduceRational(num, den);
  }
  // Simple fraction a/b
  const fracMatch = clean.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
  if (fracMatch) {
    const n = BigInt(fracMatch[1]);
    const d = BigInt(fracMatch[2]);
    if (d === 0n) return null;
    return reduceRational(d < 0n ? -n : n, d < 0n ? -d : d);
  }
  return null;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function reduceRational(num: bigint, den: bigint): { num: bigint; den: bigint } {
  const g = gcdBigInt(num, den);
  return { num: num / g, den: den / g };
}

export function checkShortAnswerMatch(
  studentRaw: string | null | undefined,
  acceptedAnswers: string[],
  config: ShortAnswerConfig = DEFAULT_SHORT_ANSWER_CONFIG
): { isCorrect: boolean; normalizedStudent: string } {
  const normalizedStudent = normalizeShortAnswer(studentRaw, config);
  if (!normalizedStudent) {
    return { isCorrect: false, normalizedStudent: '' };
  }

  for (const acc of acceptedAnswers) {
    const normAcc = normalizeShortAnswer(acc, config);
    if (!normAcc) continue;
    if (normalizedStudent === normAcc) {
      return { isCorrect: true, normalizedStudent };
    }
    if (config.allowFractionEquivalent) {
      const r1 = tryParseExactRational(normalizedStudent);
      const r2 = tryParseExactRational(normAcc);
      if (r1 && r2 && r1.num === r2.num && r1.den === r2.den) {
        return { isCorrect: true, normalizedStudent };
      }
    }
  }

  return { isCorrect: false, normalizedStudent };
}

/**
 * GDPT 2018 Progressive True/False Scoring:
 * 1 correct statement -> 0.1 * maxPoints
 * 2 correct statements -> 0.25 * maxPoints
 * 3 correct statements -> 0.5 * maxPoints
 * 4 correct statements -> 1.0 * maxPoints
 */
export function scoreTrueFalseQuestion(
  studentMap: Record<string, boolean | null | undefined> | null | undefined,
  answerKeyMap: Record<string, boolean> | null | undefined,
  maxPoints = 1.0
): { correctCount: number; earnedPoints: number; isFullyCorrect: boolean } {
  if (!answerKeyMap) {
    return { correctCount: 0, earnedPoints: 0, isFullyCorrect: false };
  }
  const keys = Object.keys(answerKeyMap);
  if (keys.length === 0) {
    return { correctCount: 0, earnedPoints: 0, isFullyCorrect: false };
  }

  let correctCount = 0;
  for (const k of keys) {
    const studentVal = studentMap?.[k];
    if (typeof studentVal === 'boolean' && studentVal === answerKeyMap[k]) {
      correctCount++;
    }
  }

  let ratio = 0;
  if (keys.length === 4) {
    const table = [0, 0.1, 0.25, 0.5, 1.0];
    ratio = table[Math.min(4, Math.max(0, correctCount))];
  } else {
    ratio = correctCount / keys.length;
  }

  const earnedPoints = Number((maxPoints * ratio).toFixed(4));
  return {
    correctCount,
    earnedPoints,
    isFullyCorrect: correctCount === keys.length,
  };
}

export function gradeObjectiveQuestion(params: {
  questionType: QuestionType;
  maxPoints: number;
  selectedChoice?: string | null;
  trueFalseAnswers?: Record<string, boolean | null | undefined> | null;
  shortAnswerRaw?: string | null;
  correctChoice?: string | null;
  trueFalseKeys?: Record<string, boolean> | null;
  acceptedShortAnswers?: string[] | null;
  shortAnswerConfig?: ShortAnswerConfig;
}): {
  isCorrect: boolean | null;
  earnedPoints: number;
  normalizedShortAnswer: string;
} {
  if (params.questionType === 'multiple_choice') {
    const sel = (params.selectedChoice || '').trim().toUpperCase();
    const corr = (params.correctChoice || '').trim().toUpperCase();
    const ok = Boolean(sel && corr && sel === corr);
    return {
      isCorrect: ok,
      earnedPoints: ok ? params.maxPoints : 0,
      normalizedShortAnswer: '',
    };
  }

  if (params.questionType === 'true_false') {
    const res = scoreTrueFalseQuestion(
      params.trueFalseAnswers,
      params.trueFalseKeys,
      params.maxPoints
    );
    return {
      isCorrect: res.isFullyCorrect,
      earnedPoints: res.earnedPoints,
      normalizedShortAnswer: '',
    };
  }

  if (params.questionType === 'short_answer') {
    const res = checkShortAnswerMatch(
      params.shortAnswerRaw,
      params.acceptedShortAnswers || [],
      params.shortAnswerConfig || DEFAULT_SHORT_ANSWER_CONFIG
    );
    return {
      isCorrect: res.isCorrect,
      earnedPoints: res.isCorrect ? params.maxPoints : 0,
      normalizedShortAnswer: res.normalizedStudent,
    };
  }

  // Essay or unknown -> pending manual teacher grading
  return {
    isCorrect: null,
    earnedPoints: 0,
    normalizedShortAnswer: '',
  };
}
