import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { detectExamClassification } from '../curriculum';
import {
  extractGoogleDriveFileId,
  isMarkdownTableLine,
  parseLatexTabularToTableBlock,
  parseMarkdownPipeTable,
} from '../question-raw-serializer';
import { probeImageDimensions } from '../storage';
import {
  PERIODIC_TERM_LABELS,
  type ChoiceItem,
  type ContentBlock,
  type ContentCategory,
  type CurriculumMap,
  type ParseWarning,
  type PeriodicTerm,
  type QuestionType,
  type SubStatementItem,
  type TableCellData,
} from '../types';
import { convertOmmlNodeToLatex } from './omml-to-latex';
import {
  convertWmfToSvg,
  extractMathFromOleAndWmf,
  validateKatexLatex,
} from './wmf-mathtype';

type XmlOrderedNode = Record<string, unknown>;

export interface ExtractedRawAsset {
  tempId: string;
  assetType: 'question_image' | 'formula_image' | 'rubric_image' | 'unassigned_image';
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  width?: number | null;
  height?: number | null;
  linkedQuestionTempId?: string;
  linkedGroupTempId?: string;
}

export interface ExtractedQuestionGroup {
  tempId: string;
  sectionTempId: string;
  title: string;
  promptBlocks: ContentBlock[];
  targetSectionQuestionNumbers?: number[];
  orderIndex: number;
}

export interface ExtractedAnswerKey {
  correctChoice?: 'A' | 'B' | 'C' | 'D' | null;
  trueFalseKeys?: Record<'a' | 'b' | 'c' | 'd', boolean> | null;
  acceptedShortAnswers?: string[] | null;
  rubricBlocks: ContentBlock[];
}

export interface ExtractedQuestion {
  tempId: string;
  sectionTempId: string;
  groupTempId?: string | null;
  questionNumber: number;
  sectionQuestionNumber: number;
  questionLabel: string;
  questionType: QuestionType;
  points: number;
  orderIndex: number;
  isRequired: boolean;
  stemBlocks: ContentBlock[];
  choices: ChoiceItem[];
  statements: SubStatementItem[];
  answerHint?: string | null;
  needsReview: boolean;
  reviewNote?: string | null;
  answerKey: ExtractedAnswerKey;
}

export interface ExtractedSection {
  tempId: string;
  partLabel: string;
  title: string;
  instructions: string;
  sharedStemBlocks: ContentBlock[];
  scoringRule: 'standard_mcq' | 'gdpt2018_true_false' | 'short_answer' | 'essay';
  defaultQuestionType: QuestionType;
  pointsPerQuestion: number;
  totalPoints: number;
  orderIndex: number;
}

export interface ParsedDocxExam {
  examCode: string;
  title: string;
  subject: string;
  grade: string;
  contentCategory: ContentCategory;
  periodicTerm: PeriodicTerm | null;
  chapterName: string | null;
  lessonName: string | null;
  semester: string;
  topic: string;
  durationMinutes: number;
  schoolHeader: string;
  teacherNote: string;
  sections: ExtractedSection[];
  groups: ExtractedQuestionGroup[];
  questions: ExtractedQuestion[];
  assets: ExtractedRawAsset[];
  warnings: ParseWarning[];
  hasEssay: boolean;
  totalPoints: number;
  formulaCount: number;
  figureCount: number;
  tableCount: number;
  answeredQuestionCount: number;
  rubricQuestionCount: number;
}

interface RelEntry {
  id: string;
  type: string;
  target: string;
}

interface NumberingInfo {
  questionNumIds: Set<string>;
}

interface StyledRunToken {
  block: ContentBlock;
  color?: string;
  highlight?: string;
}

interface ParsedParagraph {
  kind: 'p';
  numId?: string;
  ilvl?: string;
  pStyle?: string;
  tokens: StyledRunToken[];
  blocks: ContentBlock[];
  plainText: string;
}

interface ParsedTable {
  kind: 'tbl';
  rows: TableCellData[][];
  plainRows: string[][];
}

type BodyItem = ParsedParagraph | ParsedTable;

function localTag(tagName: string): string {
  const idx = tagName.indexOf(':');
  return idx === -1 ? tagName : tagName.slice(idx + 1);
}

function getAttrs(node: XmlOrderedNode): Record<string, string> {
  const raw = node[':@'];
  if (!raw || typeof raw !== 'object') return {};
  return raw as Record<string, string>;
}

function getAttr(node: XmlOrderedNode, localAttrName: string): string | undefined {
  const attrs = getAttrs(node);
  for (const [k, v] of Object.entries(attrs)) {
    const clean = k.startsWith('@_') ? k.slice(2) : k;
    if (clean === localAttrName || clean.endsWith(`:${localAttrName}`)) {
      return String(v);
    }
  }
  return undefined;
}

function guessMimeType(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'wmf':
      return 'image/x-wmf';
    case 'emf':
      return 'image/x-emf';
    default:
      return 'application/octet-stream';
  }
}

function formulaToComparableText(latex: string): string {
  return latex
    .replace(/^\$+|\$+$/g, '')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^{}]*)\}/g, '$1')
    .replace(/\\left|\\right/g, '')
    .replace(/\\dfrac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\,|\\;|\\!/g, '')
    .replace(/\\cdot/g, '*')
    .replace(/^\{([^{}]+)\}$/, '$1')
    .trim();
}

export function blocksToPlainText(blocks: ContentBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'text') {
      parts.push(b.text);
    } else if (b.type === 'formula') {
      parts.push(formulaToComparableText(b.latex || b.fallbackText || ''));
    } else if (b.type === 'line_break') {
      parts.push('\n');
    } else if (b.type === 'table') {
      for (const r of b.rows) {
        parts.push(r.map((c) => blocksToPlainText(c.blocks)).join(' | '));
      }
    }
  }
  return parts.join('').replace(/\u00a0/g, ' ');
}

/**
 * Parse inline Markdown (**bold**, *italic*) in plain text segments outside LaTeX math
 * (used extensively in "Toán mã LaTeX" Word files such as folder 26_27_CKI).
 */
function splitMarkdownInPlainText(
  text: string,
  fmt: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    superscript?: boolean;
    subscript?: boolean;
  }
): ContentBlock[] {
  if (!text.includes('*')) {
    return text ? [{ type: 'text', text, ...fmt }] : [];
  }
  const mdRegex = /(\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*)/g;
  const out: ContentBlock[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = mdRegex.exec(text)) !== null) {
    if (m.index > last) {
      out.push({ type: 'text', text: text.slice(last, m.index), ...fmt });
    }
    if (m[2] !== undefined) {
      out.push({ type: 'text', text: m[2], ...fmt, bold: true });
    } else if (m[3] !== undefined) {
      out.push({ type: 'text', text: m[3], ...fmt, italic: true });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    out.push({ type: 'text', text: text.slice(last), ...fmt });
  }
  return out;
}

/**
 * Splits "Toán mã LaTeX" inline/display formulas ($...$, $$...$$, \(...\), \[...\],
 * \begin{tikzpicture}...\end{tikzpicture}, \begin{cases}...\end{cases}, \begin{aligned}...\end{aligned})
 * and Markdown (**bold**, *italic*) into structured ContentBlocks.
 */
function splitInlineLatexInText(
  text: string,
  fmt: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    superscript?: boolean;
    subscript?: boolean;
  }
): ContentBlock[] {
  if (
    !text.includes('$') &&
    !text.includes('\\(') &&
    !text.includes('\\[') &&
    !text.includes('\\begin{') &&
    !text.includes('*') &&
    !text.includes('IMAGE_URL') &&
    !text.includes('drive.google.com') &&
    !text.includes('![')
  ) {
    return [{ type: 'text', text, ...fmt }];
  }

  const regex =
    /(\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}|\\begin\{tabular\}\s*(?:\[[^\]]*\])?\s*\{[^}]*\}[\s\S]*?\\end\{tabular\}|\[\s*IMAGE_URL\s*:\s*([^\]]+)\]|!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/drive\.google\.com\/(?:file\/d\/[a-zA-Z0-9_-]+[^\s)]*|(?:open|uc|thumbnail)\?[^\s)]+)|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$|\\begin\{(?:cases|aligned)\}[\s\S]+?\\end\{(?:cases|aligned)\})/g;
  const out: ContentBlock[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      out.push(...splitMarkdownInPlainText(text.slice(lastIdx, match.index), fmt));
    }
    const token = match[0];
    if (token.startsWith('\\begin{tikzpicture}')) {
      out.push({ type: 'tikz', code: token.trim() });
    } else if (token.startsWith('\\begin{tabular}')) {
      const tbl = parseLatexTabularToTableBlock(token);
      if (tbl) out.push(tbl);
      else out.push(...splitMarkdownInPlainText(token, fmt));
    } else if (match[2]) {
      out.push({
        type: 'image',
        assetId: '',
        externalUrl: match[2].trim(),
        alt: 'Hình vẽ đề bài',
      });
    } else if (match[4]) {
      out.push({
        type: 'image',
        assetId: '',
        externalUrl: match[4].trim(),
        alt: (match[3] || 'Hình vẽ đề bài').trim(),
      });
    } else if (/^https?:\/\/drive\.google\.com\//i.test(token) && extractGoogleDriveFileId(token)) {
      out.push({
        type: 'image',
        assetId: '',
        externalUrl: token.trim(),
        alt: 'Hình vẽ Google Drive',
      });
    } else {
      const isDisplay =
        token.startsWith('$$') ||
        token.startsWith('\\[') ||
        token.startsWith('\\begin{');
      const inner = token.startsWith('$$') || token.startsWith('\\[') || token.startsWith('\\(')
        ? token.slice(2, -2).trim()
        : token.startsWith('$')
        ? token.slice(1, -1).trim()
        : token.trim();
      if (inner && validateKatexLatex(inner, isDisplay)) {
        out.push({ type: 'formula', latex: inner, displayMode: isDisplay });
      } else if (inner) {
        // Fallback: keep formula block with latex so KaTeX throwOnError:false still renders cleanly
        out.push({ type: 'formula', latex: inner, displayMode: isDisplay });
      } else {
        out.push(...splitMarkdownInPlainText(token, fmt));
      }
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    out.push(...splitMarkdownInPlainText(text.slice(lastIdx), fmt));
  }
  return out;
}

function mergeAdjacentTextBlocks(blocks: ContentBlock[]): ContentBlock[] {
  const merged: ContentBlock[] = [];
  for (const b of blocks) {
    if (b.type === 'text') {
      if (!b.text) continue;
      const prev = merged[merged.length - 1];
      if (
        prev &&
        prev.type === 'text' &&
        Boolean(prev.bold) === Boolean(b.bold) &&
        Boolean(prev.italic) === Boolean(b.italic) &&
        Boolean(prev.underline) === Boolean(b.underline) &&
        Boolean(prev.superscript) === Boolean(b.superscript) &&
        Boolean(prev.subscript) === Boolean(b.subscript)
      ) {
        prev.text += b.text;
        continue;
      }
    }
    merged.push(b);
  }
  return merged;
}

function trimBlocksWhitespace(blocks: ContentBlock[]): ContentBlock[] {
  const cloned = mergeAdjacentTextBlocks(blocks.map((b) => ({ ...b })));
  while (cloned.length > 0) {
    const first = cloned[0];
    if (first.type === 'line_break') {
      cloned.shift();
    } else if (first.type === 'text') {
      first.text = first.text.replace(/^[\s\t]+/, '');
      if (!first.text) cloned.shift();
      else break;
    } else {
      break;
    }
  }
  while (cloned.length > 0) {
    const last = cloned[cloned.length - 1];
    if (last.type === 'line_break') {
      cloned.pop();
    } else if (last.type === 'text') {
      last.text = last.text.replace(/[\s\t]+$/, '');
      if (!last.text) cloned.pop();
      else break;
    } else {
      break;
    }
  }
  return cloned;
}

async function parseRelationships(zip: JSZip): Promise<Map<string, RelEntry>> {
  const map = new Map<string, RelEntry>();
  const relFile = zip.file('word/_rels/document.xml.rels');
  if (!relFile) return map;
  const xmlText = await relFile.async('string');
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
  });
  const parsed = parser.parse(xmlText);
  const root = parsed?.Relationships?.Relationship;
  const list = Array.isArray(root) ? root : root ? [root] : [];
  for (const r of list) {
    const id = r['@_Id'];
    const type = String(r['@_Type'] || '').split('/').pop() || '';
    const target = String(r['@_Target'] || '');
    if (id && target) {
      map.set(id, { id, type, target });
    }
  }
  return map;
}

async function parseNumberingInfo(zip: JSZip): Promise<NumberingInfo> {
  const questionNumIds = new Set<string>();
  const numFile = zip.file('word/numbering.xml');
  if (!numFile) return { questionNumIds };
  try {
    const xmlText = await numFile.async('string');
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
    });
    const parsed = parser.parse(xmlText);
    const numbering = parsed?.['w:numbering'] || parsed?.numbering;
    if (!numbering) return { questionNumIds };

    const abstractMap = new Map<string, string>();
    const absListRaw = numbering['w:abstractNum'] || numbering.abstractNum;
    const absList = Array.isArray(absListRaw) ? absListRaw : absListRaw ? [absListRaw] : [];
    for (const abs of absList) {
      const absId = String(abs['@_w:abstractNumId'] ?? abs['@_abstractNumId'] ?? '');
      const lvlsRaw = abs['w:lvl'] || abs.lvl;
      const lvls = Array.isArray(lvlsRaw) ? lvlsRaw : lvlsRaw ? [lvlsRaw] : [];
      for (const lvl of lvls) {
        const ilvl = String(lvl['@_w:ilvl'] ?? lvl['@_ilvl'] ?? '');
        if (ilvl === '0') {
          const lvlTextObj = lvl['w:lvlText'] || lvl.lvlText;
          const lvlText = String(lvlTextObj?.['@_w:val'] ?? lvlTextObj?.['@_val'] ?? '');
          abstractMap.set(absId, lvlText);
        }
      }
    }

    const numsRaw = numbering['w:num'] || numbering.num;
    const nums = Array.isArray(numsRaw) ? numsRaw : numsRaw ? [numsRaw] : [];
    for (const num of nums) {
      const numId = String(num['@_w:numId'] ?? num['@_numId'] ?? '');
      const absObj = num['w:abstractNumId'] || num.abstractNumId;
      const absId = String(absObj?.['@_w:val'] ?? absObj?.['@_val'] ?? '');
      const lvlText = abstractMap.get(absId) || '';
      if (/câu\s*%1|bài\s*%1/i.test(lvlText)) {
        questionNumIds.add(numId);
      }
    }
  } catch {
    // ignore malformed numbering.xml
  }
  return { questionNumIds };
}

function resolveWordMediaTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  if (target.startsWith('word/')) return target;
  return `word/${target.replace(/^\.\//, '')}`;
}

export async function parseStandardizedDocx(
  docxBuffer: Buffer,
  originalFilename: string,
  catalog?: CurriculumMap,
  relativePath?: string
): Promise<ParsedDocxExam> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(docxBuffer);
  } catch {
    throw new Error(
      `Tệp "${originalFilename}" không phải là file Word (.docx) hợp lệ hoặc tệp đã bị hỏng.`
    );
  }

  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error(
      `Tệp "${originalFilename}" thiếu cấu trúc word/document.xml của định dạng Word (.docx). Nếu đang dùng .doc cũ (Word 97-2003), vui lòng lưu lại dưới dạng .docx.`
    );
  }

  const [rels, numberingInfo, docXml] = await Promise.all([
    parseRelationships(zip),
    parseNumberingInfo(zip),
    docXmlFile.async('string'),
  ]);

  const xmlParser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
    parseTagValue: false,
  });

  const orderedDoc = xmlParser.parse(docXml) as XmlOrderedNode[];
  const assets: ExtractedRawAsset[] = [];
  const warnings: ParseWarning[] = [];
  const mediaCache = new Map<string, Buffer>();
  const mathCache = new Map<string, ContentBlock>();

  const readZipBuffer = async (relId: string | undefined): Promise<{ entry: RelEntry; buf: Buffer } | null> => {
    if (!relId) return null;
    const rel = rels.get(relId);
    if (!rel) return null;
    const zipPath = resolveWordMediaTarget(rel.target);
    let buf = mediaCache.get(zipPath);
    if (!buf) {
      const f = zip.file(zipPath);
      if (!f) return null;
      buf = await f.async('nodebuffer');
      mediaCache.set(zipPath, buf);
    }
    return { entry: rel, buf };
  };

  let assetSeq = 1;
  const registerImageAsset = (params: {
    originalName: string;
    mimeType: string;
    buffer: Buffer;
    assetType: ExtractedRawAsset['assetType'];
  }): { tempId: string; width: number | null; height: number | null } => {
    const tempId = `asset_${assetSeq++}`;
    const dims = probeImageDimensions(params.buffer, params.mimeType);
    assets.push({
      tempId,
      assetType: params.assetType,
      originalName: params.originalName,
      mimeType: params.mimeType,
      buffer: params.buffer,
      width: dims.width,
      height: dims.height,
    });
    return { tempId, width: dims.width, height: dims.height };
  };

  const extractDrawingInfos = (
    nodes: XmlOrderedNode[]
  ): Array<{ relId: string; cNvName?: string; descr?: string }> => {
    const ids: string[] = [];
    let cNvName: string | undefined;
    let descr: string | undefined;
    const walk = (arr: XmlOrderedNode[]) => {
      for (const n of arr) {
        for (const [k, v] of Object.entries(n)) {
          if (k === ':@' || k === '#text') continue;
          const lt = localTag(k);
          if (lt === 'Fallback') continue;
          if (lt === 'cNvPr' || lt === 'docPr') {
            const nm = getAttr(n, 'name');
            if (nm && !/^Picture\s*\d+$/i.test(nm)) cNvName = nm;
            const ds = getAttr(n, 'descr');
            if (ds) descr = ds;
          } else if (lt === 'blip') {
            const embed = getAttr(n, 'embed') || getAttr(n, 'link');
            if (embed) ids.push(embed);
          } else if (lt === 'imagedata') {
            const id = getAttr(n, 'id');
            if (id) ids.push(id);
          }
          if (Array.isArray(v)) walk(v as XmlOrderedNode[]);
        }
      }
    };
    walk(nodes);
    return ids.map((relId) => ({ relId, cNvName, descr }));
  };

  const parseOleEquationNode = async (objChildren: XmlOrderedNode[]): Promise<ContentBlock | null> => {
    let imgRelId: string | undefined;
    let oleRelId: string | undefined;

    const walk = (arr: XmlOrderedNode[]) => {
      for (const n of arr) {
        for (const [k, v] of Object.entries(n)) {
          if (k === ':@' || k === '#text') continue;
          const lt = localTag(k);
          if (lt === 'imagedata') {
            imgRelId = getAttr(n, 'id') || imgRelId;
          } else if (lt === 'OLEObject') {
            oleRelId = getAttr(n, 'id') || oleRelId;
          }
          if (Array.isArray(v)) walk(v as XmlOrderedNode[]);
        }
      }
    };
    walk(objChildren);

    const cacheKey = `${imgRelId || ''}|${oleRelId || ''}`;
    const cached = mathCache.get(cacheKey);
    if (cached) return { ...cached };

    const [imgData, oleData] = await Promise.all([
      readZipBuffer(imgRelId),
      readZipBuffer(oleRelId),
    ]);

    const extracted = extractMathFromOleAndWmf({
      wmfBuffer: imgData?.buf ?? null,
      oleBuffer: oleData?.buf ?? null,
    });

    let block: ContentBlock;
    if (extracted.latex && extracted.isValidKatex) {
      block = {
        type: 'formula',
        latex: extracted.latex,
        displayMode: false,
      };
    } else if (extracted.svgFallback) {
      const reg = registerImageAsset({
        originalName: `${(imgData?.entry.target.split('/').pop() || 'formula').replace(/\.\w+$/, '')}.svg`,
        mimeType: 'image/svg+xml',
        buffer: extracted.svgFallback,
        assetType: 'formula_image',
      });
      block = {
        type: 'formula',
        latex: '',
        assetId: reg.tempId,
        needsReview: true,
      };
    } else if (imgData) {
      const mime = guessMimeType(imgData.entry.target);
      const reg = registerImageAsset({
        originalName: imgData.entry.target.split('/').pop() || 'formula.bin',
        mimeType: mime,
        buffer: imgData.buf,
        assetType: 'formula_image',
      });
      block = {
        type: 'formula',
        latex: '',
        assetId: reg.tempId,
        needsReview: true,
      };
    } else {
      block = {
        type: 'formula',
        latex: '',
        fallbackText: '[Công thức cần kiểm tra]',
        needsReview: true,
      };
    }

    mathCache.set(cacheKey, block);
    return { ...block };
  };

  const parseRunNode = async (runChildren: XmlOrderedNode[]): Promise<StyledRunToken[]> => {
    let bold = false;
    let italic = false;
    let underline = false;
    let superscript = false;
    let subscript = false;
    let color: string | undefined;
    let highlight: string | undefined;

    for (const ch of runChildren) {
      for (const [k, v] of Object.entries(ch)) {
        if (k === ':@' || k === '#text') continue;
        if (localTag(k) === 'rPr' && Array.isArray(v)) {
          for (const pr of v as XmlOrderedNode[]) {
            for (const [pk] of Object.entries(pr)) {
              if (pk === ':@' || pk === '#text') continue;
              const plt = localTag(pk);
              const val = getAttr(pr, 'val');
              if (plt === 'b' && val !== '0' && val !== 'false') bold = true;
              if (plt === 'i' && val !== '0' && val !== 'false') italic = true;
              if (plt === 'u' && val !== 'none' && val !== '0' && val !== 'false') underline = true;
              if (plt === 'vertAlign') {
                if (val === 'superscript') superscript = true;
                if (val === 'subscript') subscript = true;
              }
              if (plt === 'color' && val && val !== 'auto' && val !== '000000') {
                color = val.toUpperCase();
              }
              if (plt === 'highlight' && val && val !== 'none') {
                highlight = val;
              }
            }
          }
        }
      }
    }

    const out: StyledRunToken[] = [];
    const fmt = {
      ...(bold ? { bold: true } : {}),
      ...(italic ? { italic: true } : {}),
      ...(underline ? { underline: true } : {}),
      ...(superscript ? { superscript: true } : {}),
      ...(subscript ? { subscript: true } : {}),
    };

    for (const ch of runChildren) {
      for (const [k, v] of Object.entries(ch)) {
        if (k === ':@' || k === '#text') continue;
        const lt = localTag(k);
        const arr = Array.isArray(v) ? (v as XmlOrderedNode[]) : [];

        if (lt === 'rPr') continue;

        if (lt === 't') {
          const txt = arr
            .map((c) => ('#text' in c && c['#text'] !== undefined ? String(c['#text']) : ''))
            .join('');
          if (txt) {
            out.push({ block: { type: 'text', text: txt, ...fmt }, color, highlight });
          }
        } else if (lt === 'tab') {
          out.push({ block: { type: 'text', text: '\t' }, color, highlight });
        } else if (lt === 'br' || lt === 'cr') {
          out.push({ block: { type: 'line_break' } });
        } else if (lt === 'object') {
          const mathBlk = await parseOleEquationNode(arr);
          if (mathBlk) out.push({ block: mathBlk });
        } else if (lt === 'drawing' || lt === 'pict' || lt === 'AlternateContent') {
          const dInfos = extractDrawingInfos([ch]);
          for (const dInfo of dInfos) {
            const media = await readZipBuffer(dInfo.relId);
            if (!media) continue;
            const origName = media.entry.target.split('/').pop() || 'figure.png';
            let mime = guessMimeType(origName);
            let buf = media.buf;
            let finalName = dInfo.cNvName || origName;
            if (mime === 'image/x-wmf') {
              const svg = convertWmfToSvg(buf);
              if (svg) {
                buf = svg;
                mime = 'image/svg+xml';
                finalName = finalName.replace(/\.wmf$/i, '.svg');
              }
            }
            const reg = registerImageAsset({
              originalName: finalName,
              mimeType: mime,
              buffer: buf,
              assetType: 'question_image',
            });
            // If Word picture alt-text carries embedded TikZ geometry code, render as vector TikZ with PNG fallback!
            if (dInfo.descr && dInfo.descr.includes('\\begin{tikzpicture}')) {
              const tm = dInfo.descr.match(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/);
              if (tm) {
                out.push({
                  block: {
                    type: 'tikz',
                    code: tm[0].trim(),
                    fallbackAssetId: reg.tempId,
                  },
                });
                continue;
              }
            }
            out.push({
              block: {
                type: 'image',
                assetId: reg.tempId,
                alt: `Hình minh họa (${finalName})`,
                ...(reg.width ? { width: reg.width } : {}),
                ...(reg.height ? { height: reg.height } : {}),
              },
            });
          }
        }
      }
    }

    return out;
  };

  const parseParagraphNode = async (pChildren: XmlOrderedNode[]): Promise<ParsedParagraph> => {
    let numId: string | undefined;
    let ilvl: string | undefined;
    let pStyle: string | undefined;
    const tokens: StyledRunToken[] = [];

    const walkInline = async (nodes: XmlOrderedNode[]) => {
      for (const n of nodes) {
        for (const [k, v] of Object.entries(n)) {
          if (k === ':@' || k === '#text') continue;
          const lt = localTag(k);
          const arr = Array.isArray(v) ? (v as XmlOrderedNode[]) : [];

          if (lt === 'pPr') {
            for (const ppr of arr) {
              for (const [pk, pv] of Object.entries(ppr)) {
                if (pk === ':@' || pk === '#text') continue;
                const plt = localTag(pk);
                if (plt === 'pStyle') {
                  pStyle = getAttr(ppr, 'val');
                } else if (plt === 'numPr' && Array.isArray(pv)) {
                  for (const np of pv as XmlOrderedNode[]) {
                    for (const [nk] of Object.entries(np)) {
                      if (nk === ':@' || nk === '#text') continue;
                      if (localTag(nk) === 'numId') numId = getAttr(np, 'val');
                      if (localTag(nk) === 'ilvl') ilvl = getAttr(np, 'val');
                    }
                  }
                }
              }
            }
          } else if (lt === 'r') {
            const runTokens = await parseRunNode(arr);
            tokens.push(...runTokens);
          } else if (lt === 'oMathPara' || lt === 'oMath') {
            const isDisplay = lt === 'oMathPara';
            const converted = convertOmmlNodeToLatex(arr, isDisplay);
            tokens.push({
              block: {
                type: 'formula',
                latex: converted.latex,
                displayMode: isDisplay,
                needsReview: converted.needsReview,
              },
            });
          } else if (lt === 'hyperlink' || lt === 'smartTag' || lt === 'ins' || lt === 'sdtContent') {
            await walkInline(arr);
          } else if (lt === 'AlternateContent') {
            // Walk only mc:Choice
            for (const sub of arr) {
              for (const [sk, sv] of Object.entries(sub)) {
                if (localTag(sk) === 'Choice' && Array.isArray(sv)) {
                  await walkInline(sv as XmlOrderedNode[]);
                }
              }
            }
          }
        }
      }
    };

    await walkInline(pChildren);

    // Coalesce consecutive raw text tokens that share formatting OR bridge an unclosed '$' / '\begin{' across Word rsid runs & <w:br/> line breaks!
    const coalescedRawTokens: StyledRunToken[] = [];
    const hasUnclosedDollar = (s: string) => (s.match(/(?<!\\)\$/g) || []).length % 2 === 1;
    const hasUnclosedEnv = (s: string) => {
      const begins = (s.match(/\\begin\{[a-zA-Z*]+\}/g) || []).length;
      const ends = (s.match(/\\end\{[a-zA-Z*]+\}/g) || []).length;
      return begins > ends;
    };
    for (const tok of tokens) {
      const prev = coalescedRawTokens[coalescedRawTokens.length - 1];
      if (
        prev &&
        prev.block.type === 'text' &&
        prev.block.text !== '\t' &&
        tok.block.type === 'line_break' &&
        (hasUnclosedEnv(prev.block.text) || hasUnclosedDollar(prev.block.text))
      ) {
        prev.block = {
          ...prev.block,
          text: prev.block.text + '\n',
        };
        continue;
      }
      if (prev && prev.block.type === 'text' && tok.block.type === 'text' && tok.block.text !== '\t') {
        const sameStyle =
          Boolean(prev.block.bold) === Boolean(tok.block.bold) &&
          Boolean(prev.block.italic) === Boolean(tok.block.italic) &&
          Boolean(prev.block.underline) === Boolean(tok.block.underline) &&
          Boolean(prev.block.superscript) === Boolean(tok.block.superscript) &&
          Boolean(prev.block.subscript) === Boolean(tok.block.subscript) &&
          prev.color === tok.color &&
          prev.highlight === tok.highlight;
        const bridgingLatex =
          prev.block.text !== '\t' &&
          (hasUnclosedDollar(prev.block.text) || hasUnclosedEnv(prev.block.text));

        if (sameStyle || bridgingLatex) {
          prev.block = {
            ...prev.block,
            text: prev.block.text + tok.block.text,
          };
          continue;
        }
      }
      coalescedRawTokens.push(tok);
    }

    // Now split inline LaTeX ($...$, $$...$$, \begin{tikzpicture}...), and Markdown (**bold**, *italic*)
    const finalTokens: StyledRunToken[] = [];
    for (const tok of coalescedRawTokens) {
      if (tok.block.type === 'text' && tok.block.text !== '\t') {
        const { bold, italic, underline, superscript, subscript } = tok.block;
        const expanded = splitInlineLatexInText(tok.block.text, {
          ...(bold ? { bold: true } : {}),
          ...(italic ? { italic: true } : {}),
          ...(underline ? { underline: true } : {}),
          ...(superscript ? { superscript: true } : {}),
          ...(subscript ? { subscript: true } : {}),
        });
        for (const eb of expanded) {
          finalTokens.push({ block: eb, color: tok.color, highlight: tok.highlight });
        }
      } else {
        finalTokens.push(tok);
      }
    }

    const blocks = mergeAdjacentTextBlocks(finalTokens.map((t) => t.block));
    const plainText = blocksToPlainText(blocks).trim();
    return {
      kind: 'p',
      numId,
      ilvl,
      pStyle,
      tokens: finalTokens,
      blocks,
      plainText,
    };
  };

  const parseTableNode = async (tblChildren: XmlOrderedNode[]): Promise<ParsedTable> => {
    const rows: TableCellData[][] = [];
    const plainRows: string[][] = [];
    // Track active vertical merges (`<w:vMerge/>`) keyed by grid column index -> anchor cell object
    const activeVMerges = new Map<number, TableCellData>();

    for (const ch of tblChildren) {
      for (const [k, v] of Object.entries(ch)) {
        if (k === ':@' || k === '#text') continue;
        if (localTag(k) === 'tr' && Array.isArray(v)) {
          const rowCells: TableCellData[] = [];
          const rowPlain: string[] = [];
          let isHeaderRow = false;
          let gridCol = 0;

          for (const trChild of v as XmlOrderedNode[]) {
            for (const [tk, tv] of Object.entries(trChild)) {
              if (tk === ':@' || tk === '#text') continue;
              const tlt = localTag(tk);
              if (tlt === 'trPr' && Array.isArray(tv)) {
                for (const tpr of tv as XmlOrderedNode[]) {
                  for (const [tprK] of Object.entries(tpr)) {
                    if (localTag(tprK) === 'tblHeader') isHeaderRow = true;
                  }
                }
              } else if (tlt === 'tc' && Array.isArray(tv)) {
                let colspan: number | undefined;
                let vMergeMode: 'none' | 'restart' | 'continue' = 'none';
                const cellBlocks: ContentBlock[] = [];
                let firstPara = true;
                for (const tcChild of tv as XmlOrderedNode[]) {
                  for (const [ck, cv] of Object.entries(tcChild)) {
                    if (ck === ':@' || ck === '#text') continue;
                    const clt = localTag(ck);
                    const carr = Array.isArray(cv) ? (cv as XmlOrderedNode[]) : [];
                    if (clt === 'tcPr') {
                      for (const pr of carr) {
                        for (const [prk] of Object.entries(pr)) {
                          const pTag = localTag(prk);
                          if (pTag === 'gridSpan') {
                            const gs = Number(getAttr(pr, 'val') || '1');
                            if (gs > 1) colspan = gs;
                          } else if (pTag === 'vMerge') {
                            const vmVal = (getAttr(pr, 'val') || '').toLowerCase();
                            vMergeMode = vmVal === 'restart' ? 'restart' : 'continue';
                          }
                        }
                      }
                    } else if (clt === 'p') {
                      const p = await parseParagraphNode(carr);
                      if (p.blocks.length > 0) {
                        if (!firstPara) cellBlocks.push({ type: 'line_break' });
                        cellBlocks.push(...p.blocks);
                        firstPara = false;
                      }
                    } else if (clt === 'tbl') {
                      // Support nested Word tables cleanly
                      const nestedTbl = await parseTableNode(carr);
                      if (nestedTbl.rows.length > 0) {
                        cellBlocks.push({ type: 'table', rows: nestedTbl.rows });
                      }
                    }
                  }
                }

                const spanCols = colspan || 1;
                const cleaned = trimBlocksWhitespace(cellBlocks);
                rowPlain.push(blocksToPlainText(cleaned).trim());

                if (vMergeMode === 'continue' && activeVMerges.has(gridCol)) {
                  const anchor = activeVMerges.get(gridCol)!;
                  anchor.rowspan = (anchor.rowspan || 1) + 1;
                } else {
                  const cellObj: TableCellData = {
                    blocks: cleaned,
                    ...(colspan ? { colspan } : {}),
                    ...(isHeaderRow ? { isHeader: true } : {}),
                  };
                  rowCells.push(cellObj);
                  if (vMergeMode === 'restart') {
                    for (let sc = 0; sc < spanCols; sc++) activeVMerges.set(gridCol + sc, cellObj);
                  } else {
                    for (let sc = 0; sc < spanCols; sc++) activeVMerges.delete(gridCol + sc);
                  }
                }
                gridCol += spanCols;
              }
            }
          }
          if (rowCells.length > 0 || rowPlain.some(Boolean)) {
            rows.push(rowCells);
            plainRows.push(rowPlain);
          }
        }
      }
    }

    return { kind: 'tbl', rows, plainRows };
  };

  // Locate w:document -> w:body
  let bodyChildren: XmlOrderedNode[] = [];
  for (const top of orderedDoc) {
    for (const [k, v] of Object.entries(top)) {
      if (localTag(k) === 'document' && Array.isArray(v)) {
        for (const dChild of v as XmlOrderedNode[]) {
          for (const [dk, dv] of Object.entries(dChild)) {
            if (localTag(dk) === 'body' && Array.isArray(dv)) {
              bodyChildren = dv as XmlOrderedNode[];
            }
          }
        }
      }
    }
  }

  const rawBodyItems: BodyItem[] = [];
  for (const bNode of bodyChildren) {
    for (const [k, v] of Object.entries(bNode)) {
      if (k === ':@' || k === '#text') continue;
      const lt = localTag(k);
      const arr = Array.isArray(v) ? (v as XmlOrderedNode[]) : [];
      if (lt === 'p') {
        rawBodyItems.push(await parseParagraphNode(arr));
      } else if (lt === 'tbl') {
        rawBodyItems.push(await parseTableNode(arr));
      }
    }
  }

  // Coalesce multi-paragraph \begin{tikzpicture}...\end{tikzpicture}, \begin{tabular}...\end{tabular},
  // and consecutive Markdown pipe-table rows `| ... | ... |` into structured blocks!
  const bodyItems: BodyItem[] = [];
  for (let i = 0; i < rawBodyItems.length; i++) {
    const it = rawBodyItems[i];
    if (
      it.kind === 'p' &&
      it.plainText.includes('\\begin{tikzpicture}') &&
      !it.plainText.includes('\\end{tikzpicture}')
    ) {
      const lines = [it.plainText];
      let j = i + 1;
      let closed = false;
      while (j < rawBodyItems.length && j - i < 120) {
        const nxt = rawBodyItems[j];
        if (nxt.kind !== 'p') break;
        lines.push(nxt.plainText);
        if (nxt.plainText.includes('\\end{tikzpicture}')) {
          closed = true;
          j++;
          break;
        }
        j++;
      }
      if (closed) {
        const fullTikz = lines.join('\n');
        const tm = fullTikz.match(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/);
        if (tm) {
          const tikzBlk: ContentBlock = { type: 'tikz', code: tm[0].trim() };
          bodyItems.push({
            kind: 'p',
            tokens: [{ block: tikzBlk }],
            blocks: [tikzBlk],
            plainText: '',
          });
          i = j - 1;
          continue;
        }
      }
    }

    // Multi-paragraph LaTeX \begin{tabular} ... \end{tabular}
    if (
      it.kind === 'p' &&
      it.plainText.includes('\\begin{tabular}') &&
      !it.plainText.includes('\\end{tabular}')
    ) {
      const lines = [it.plainText];
      let j = i + 1;
      let closed = false;
      while (j < rawBodyItems.length && j - i < 120) {
        const nxt = rawBodyItems[j];
        if (nxt.kind !== 'p') break;
        lines.push(nxt.plainText);
        if (nxt.plainText.includes('\\end{tabular}')) {
          closed = true;
          j++;
          break;
        }
        j++;
      }
      if (closed) {
        const tblBlk = parseLatexTabularToTableBlock(lines.join('\n'));
        if (tblBlk && tblBlk.type === 'table') {
          bodyItems.push({
            kind: 'tbl',
            rows: tblBlk.rows,
            plainRows: tblBlk.rows.map((r) =>
              r.map((c) => blocksToPlainText(c.blocks).trim())
            ),
          });
          i = j - 1;
          continue;
        }
      }
    }

    // Consecutive Markdown pipe-table rows `| ... | ... |`
    if (it.kind === 'p' && isMarkdownTableLine(it.plainText)) {
      const mdLines = [it.plainText];
      let j = i + 1;
      while (j < rawBodyItems.length && j - i < 80) {
        const nxt = rawBodyItems[j];
        if (nxt.kind !== 'p' || !isMarkdownTableLine(nxt.plainText)) break;
        mdLines.push(nxt.plainText);
        j++;
      }
      if (mdLines.length >= 2) {
        const tblBlk = parseMarkdownPipeTable(mdLines);
        if (tblBlk && tblBlk.type === 'table') {
          bodyItems.push({
            kind: 'tbl',
            rows: tblBlk.rows,
            plainRows: tblBlk.rows.map((r) =>
              r.map((c) => blocksToPlainText(c.blocks).trim())
            ),
          });
          i = j - 1;
          continue;
        }
      }
    }

    bodyItems.push(it);
  }

  // =========================================================================
  // METADATA & STRUCTURAL STATE MACHINE
  // =========================================================================
  const baseFilenameCode = originalFilename
    .replace(/\.docx$/i, '')
    .replace(/(_dap_an|-dap-an|\s+dap\s+an)$/i, '')
    .trim();

  let examCode = '';
  let title = '';
  const subject = 'Toán';
  let grade = '';
  let semester = 'Chưa phân loại';
  let topic = 'Chưa phân loại';
  let durationMinutes = 90;
  let schoolHeader = '';
  let teacherNote = '';
  const collectedHeaderLines: string[] = [];

  const applyMetadataHeuristics = (txt: string) => {
    collectedHeaderLines.push(txt);
    const codeMatch =
      txt.match(/\[\s*MÃ\s*ĐỀ\s*:\s*([^\]]+)\]/i) ||
      txt.match(/MÃ\s*ĐỀ\s*[:\-]\s*([A-Za-z0-9_.-]+)/i);
    if (codeMatch && !examCode) {
      examCode = codeMatch[1].replace(/[).,\s]+$/g, '').trim();
    }

    const gradeMatch =
      txt.match(/\[\s*KHỐI\s*:\s*(\d{1,2})\s*\]/i) ||
      txt.match(/\b(?:TOÁN|LỚP|KHỐI)\s*(1[0-2]|[6-9])\b/i);
    if (gradeMatch) {
      grade = gradeMatch[1];
    }

    if (/CUỐI\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:II|2)|CKII|HK\s*2|HỌC\s*K[ÌỲ]\s*(?:II|2)/i.test(txt)) {
      semester = 'Học kỳ 2';
    } else if (/GIỮA\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:II|2)|GKII/i.test(txt)) {
      semester = 'Giữa học kỳ 2';
    } else if (/CUỐI\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:I|1)\b|CKI\b|HK\s*1|HỌC\s*K[ÌỲ]\s*(?:I|1)\b/i.test(txt)) {
      semester = 'Học kỳ 1';
    } else if (/GIỮA\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:I|1)\b|GKI\b/i.test(txt)) {
      semester = 'Giữa học kỳ 1';
    } else if (/VÀO\s*(?:LỚP\s*)?10|TUYỂN\s*SINH\s*10/i.test(txt)) {
      semester = 'Ôn thi vào 10';
    } else if (/TỐT\s*NGHIỆP\s*THPT|THPT\s*QUỐC\s*GIA/i.test(txt)) {
      semester = 'Ôn thi THPT';
    }

    const durMatch =
      txt.match(/\[\s*THỜI\s*GIAN\s*:\s*(\d{1,3})/i) ||
      txt.match(/Thời\s*gian(?:\s*làm\s*bài)?\s*[:\-]?\s*\$?(\d{2,3})\$?\s*phút/i);
    if (durMatch) {
      const mins = Number(durMatch[1]);
      if (mins >= 5 && mins <= 300) durationMinutes = mins;
    }

    const topicMatch = txt.match(/\[\s*CHỦ\s*ĐỀ\s*:\s*([^\]]+)\]/i);
    if (topicMatch) {
      topic = topicMatch[1].trim();
    }
  };

  // Inspect top header table within the first few bodyItems (even when preceded by a `[MÃ ĐỀ: ...]` metadata paragraph!)
  let startIndex = 0;
  for (let hIdx = 0; hIdx < Math.min(bodyItems.length, 4); hIdx++) {
    const item = bodyItems[hIdx];
    if (item.kind === 'p') {
      const pTxt = item.plainText.trim();
      if (!pTxt) continue;
      if (/^\[\s*(?:MÃ\s*ĐỀ|KHỐI|THỜI\s*GIAN|CHỦ\s*ĐỀ)\s*:/i.test(pTxt)) {
        applyMetadataHeuristics(pTxt);
        startIndex = hIdx + 1;
        continue;
      }
      break;
    }
    if (
      item.kind === 'tbl' &&
      item.plainRows.length <= 2 &&
      item.plainRows[0]?.length === 2
    ) {
      const leftTxt = item.plainRows.map((r) => r[0] || '').join('\n').trim();
      const rightTxt = item.plainRows.map((r) => r[1] || '').join('\n').trim();
      if (/EDUCATION|TRƯỜNG|PHÒNG\s*GD|SỞ\s*GD|ĐỀ\s*(?:ÔN\s*TẬP|KIỂM\s*TRA|THI)/i.test(leftTxt + ' ' + rightTxt)) {
        schoolHeader = leftTxt.replace(/\s*\n\s*/g, ' — ').trim();
        applyMetadataHeuristics(leftTxt + '\n' + rightTxt);

        // Remove assets inside header logo cell so school logo isn't flagged as unassigned figure
        const headerAssetIds = new Set<string>();
        for (const row of item.rows) {
          for (const cell of row) {
            for (const blk of cell.blocks) {
              if (blk.type === 'image') headerAssetIds.add(blk.assetId);
            }
          }
        }
        if (headerAssetIds.size > 0) {
          for (let i = assets.length - 1; i >= 0; i--) {
            if (headerAssetIds.has(assets[i].tempId)) {
              assets.splice(i, 1);
            }
          }
        }

        const cleanedRight = rightTxt
          .replace(/^\s*ĐÁP\s*ÁN\s+/i, '')
          .replace(/\(?\s*MÃ\s*ĐỀ\s*[:\-][^)\n]+\)?\.?/gi, '')
          .replace(/\s*\n\s*/g, ' — ')
          .trim();
        if (cleanedRight) {
          title = cleanedRight;
        }
        startIndex = hIdx + 1;
      }
      break;
    }
    break;
  }

  const sections: ExtractedSection[] = [];
  const groups: ExtractedQuestionGroup[] = [];
  const questions: ExtractedQuestion[] = [];

  // Answer table stores per sectionTempId -> sectionQuestionNumber (or global key)
  const mcqTableAnswers = new Map<string, Map<number, 'A' | 'B' | 'C' | 'D'>>();
  const tfTableAnswers = new Map<string, Map<number, Record<'a' | 'b' | 'c' | 'd', boolean>>>();
  const saTableAnswers = new Map<string, Map<number, string[]>>();
  const globalMcqAnswers = new Map<number, 'A' | 'B' | 'C' | 'D'>();

  let currentSection: ExtractedSection | null = null;
  let currentGroup: ExtractedQuestionGroup | null = null;
  let groupRemainingCount = 0;
  let currentQuestion: ExtractedQuestion | null = null;
  let inAnswerTableZone = false;
  let inEndOfDocAnswerZone = false;
  let inSolution = false;
  let globalQCounter = 0;
  const sectionQCounters = new Map<string, number>();

  const ensureSection = (): ExtractedSection => {
    if (currentSection) return currentSection;
    const sec: ExtractedSection = {
      tempId: `sec_${sections.length + 1}`,
      partLabel: 'PHẦN I',
      title: 'Câu trắc nghiệm nhiều phương án lựa chọn',
      instructions: '',
      sharedStemBlocks: [],
      scoringRule: 'standard_mcq',
      defaultQuestionType: 'multiple_choice',
      pointsPerQuestion: 0.25,
      totalPoints: 0,
      orderIndex: sections.length,
    };
    sections.push(sec);
    currentSection = sec;
    return sec;
  };

  const detectSectionHeader = (plain: string): ExtractedSection | null => {
    const norm = plain.replace(/\s+/g, ' ').trim();
    const m = norm.match(
      /^(PHẦN\s*(?:I{1,3}V?|IV|[1-4])|[I]{1,3}V?\.)\s*[.:\-–]?\s*(.+)$/i
    );
    if (!m) return null;
    const rawPart = m[1].replace(/\.$/, '').toUpperCase();
    const rest = m[2].trim();
    if (!/TRẮC\s*NGHIỆM|ĐÚNG\s*[\/\-]?\s*SAI|TRẢ\s*LỜI\s*NGẮN|TỰ\s*LUẬN|NHIỀU\s*PHƯƠNG\s*ÁN/i.test(rest)) {
      return null;
    }

    let scoringRule: ExtractedSection['scoringRule'] = 'standard_mcq';
    let defaultQuestionType: QuestionType = 'multiple_choice';
    let pointsPerQuestion = 0.25;

    if (/ĐÚNG\s*[\/\-]?\s*SAI/i.test(rest)) {
      scoringRule = 'gdpt2018_true_false';
      defaultQuestionType = 'true_false';
      pointsPerQuestion = 1.0;
    } else if (/TRẢ\s*LỜI\s*NGẮN/i.test(rest)) {
      scoringRule = 'short_answer';
      defaultQuestionType = 'short_answer';
      pointsPerQuestion = 0.5;
    } else if (/TỰ\s*LUẬN/i.test(rest)) {
      scoringRule = 'essay';
      defaultQuestionType = 'essay';
      pointsPerQuestion = 1.0;
    }

    // Parse total points & per-question points if stated in header: "(3,0 điểm – Mỗi câu đúng 0,25 điểm)"
    let totalPoints = 0;
    const totalMatch = rest.match(/\(\s*(\d+(?:[.,]\d+)?)\s*điểm/i);
    if (totalMatch) {
      totalPoints = Number(totalMatch[1].replace(',', '.'));
    }
    const perMatch = rest.match(/mỗi\s*câu(?:\s*đúng)?\s*(\d+(?:[.,]\d+)?)\s*điểm/i);
    if (perMatch) {
      pointsPerQuestion = Number(perMatch[1].replace(',', '.'));
    }

    const cleanTitle = rest.replace(/\s*\([^)]*điểm[^)]*\)\s*$/i, '').trim();

    return {
      tempId: `sec_${sections.length + 1}`,
      partLabel: rawPart.startsWith('PHẦN') ? rawPart : `PHẦN ${rawPart}`,
      title: cleanTitle || rest,
      instructions: '',
      sharedStemBlocks: [],
      scoringRule,
      defaultQuestionType,
      pointsPerQuestion,
      totalPoints,
      orderIndex: sections.length,
    };
  };

  const parseAnswerTable = (tbl: ParsedTable, sec: ExtractedSection | null) => {
    const pRows = tbl.plainRows;
    if (pRows.length === 0) return;

    const secId = sec?.tempId || 'global';

    // Format B: True/False grid where Row 0 has "Câu 1 | Câu 2..." and Rows 1..4 have "a) Đ | a) Đ..."
    if (
      pRows.length >= 2 &&
      pRows[0].some((c) => /^Câu\s*\d+/i.test(c)) &&
      pRows.slice(1).some((r) => r.some((c) => /^[a-d]\s*[).:\-]?\s*[ĐDSđds]/i.test(c)))
    ) {
      const tfMap = tfTableAnswers.get(secId) || new Map();
      const colToQNum = new Map<number, number>();
      pRows[0].forEach((cell, cIdx) => {
        const qm = cell.match(/(\d+)/);
        if (qm) colToQNum.set(cIdx, Number(qm[1]));
      });
      for (let rIdx = 1; rIdx < pRows.length; rIdx++) {
        pRows[rIdx].forEach((cell, cIdx) => {
          const qNum = colToQNum.get(cIdx);
          if (!qNum) return;
          const sm = cell.match(/^([a-d])\s*[).:\-]?\s*(Đúng|Sai|Đ|S|D|T|F)(?=$|\s|[.,;:)])/i);
          if (sm) {
            const key = sm[1].toLowerCase() as 'a' | 'b' | 'c' | 'd';
            const valStr = sm[2].toUpperCase();
            const isTrue = valStr.startsWith('Đ') || valStr === 'D' || valStr === 'T';
            const existing = tfMap.get(qNum) || ({} as Record<'a' | 'b' | 'c' | 'd', boolean>);
            existing[key] = isTrue;
            tfMap.set(qNum, existing);
          }
        });
      }
      tfTableAnswers.set(secId, tfMap);
      return;
    }

    // Format C: Short Answer 2-row table: Row 0 = "Câu | 1 | 2 | 3...", Row 1 = "Đáp số | 9 | 72 | -63..."
    if (
      pRows.length === 2 &&
      /^Câu\b/i.test(pRows[0][0] || '') &&
      /^(?:Đáp\s*(?:số|án)|Kết\s*quả)/i.test(pRows[1][0] || '')
    ) {
      const saMap = saTableAnswers.get(secId) || new Map<number, string[]>();
      for (let cIdx = 1; cIdx < pRows[0].length; cIdx++) {
        const qNum = Number((pRows[0][cIdx] || '').replace(/\D+/g, ''));
        const ansRaw = (pRows[1][cIdx] || '').trim();
        if (qNum > 0 && ansRaw) {
          saMap.set(qNum, [ansRaw]);
        }
      }
      saTableAnswers.set(secId, saMap);
      return;
    }

    // Format A1: Single or multi-row MCQ cells like "1.B | 2.A | 3.A..."
    let matchedPairs = 0;
    const mcqMap = mcqTableAnswers.get(secId) || new Map<number, 'A' | 'B' | 'C' | 'D'>();
    for (const r of pRows) {
      for (const cell of r) {
        const re = /(\d+)\s*[.:\-–\s]\s*([A-D])\b/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(cell)) !== null) {
          const qn = Number(m[1]);
          const ch = m[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
          mcqMap.set(qn, ch);
          globalMcqAnswers.set(qn, ch);
          matchedPairs++;
        }
      }
    }
    if (matchedPairs > 0) {
      mcqTableAnswers.set(secId, mcqMap);
      return;
    }

    // Format A2: 2-row MCQ table: Row 0 = "Câu | 1 | 2..." or "1 | 2 | 3...", Row 1 = "Đáp án | A | B..."
    if (pRows.length >= 2) {
      for (let r = 0; r + 1 < pRows.length; r += 2) {
        const top = pRows[r];
        const bot = pRows[r + 1];
        for (let c = 0; c < Math.min(top.length, bot.length); c++) {
          const qm = top[c].match(/^(?:Câu\s*)?(\d+)$/i);
          const am = bot[c].match(/^([A-D])$/i);
          if (qm && am) {
            const qn = Number(qm[1]);
            const ch = am[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
            mcqMap.set(qn, ch);
            globalMcqAnswers.set(qn, ch);
          }
        }
      }
      if (mcqMap.size > 0) {
        mcqTableAnswers.set(secId, mcqMap);
      }
    }
  };

  /**
   * Splits a paragraph's blocks into MCQ choices if it starts with or contains A. / B. / C. / D.
   */
  const tryExtractChoicesFromParagraph = (
    p: ParsedParagraph
  ): { choices: ChoiceItem[]; inlineStyledCorrect?: 'A' | 'B' | 'C' | 'D' } | null => {
    // Must start with "A." or "C." (when A/B on line 1 and C/D on line 2) or "B." / "D."
    if (!/^[A-D]\s*\./.test(p.plainText)) return null;

    // Flatten tokens so text blocks containing "\tB. " or "   B. " split cleanly at option markers
    interface Seg {
      label: 'A' | 'B' | 'C' | 'D';
      blocks: ContentBlock[];
      labelHasUnderlineOrRed: boolean;
    }

    const segments: Seg[] = [];
    let currentSeg: Seg | null = null;

    let prevWasNonText = false;
    for (const tok of p.tokens) {
      const blk = tok.block;
      if (blk.type === 'text') {
        // Allow single leading space right after a formula block (e.g. "A. $0$ B. $1$") as well as start/tab/2+ spaces
        const markerRe = prevWasNonText
          ? /(?:^|\t|\s+)([A-D])\s*\.\s*/g
          : /(?:^|\t|\s{2,})([A-D])\s*\.\s*/g;
        let lastIdx = 0;
        let m: RegExpExecArray | null;
        let matchedAny = false;
        while ((m = markerRe.exec(blk.text)) !== null) {
          const letter = m[1] as 'A' | 'B' | 'C' | 'D';
          // If relying on single-space after formula, enforce ascending option order (A -> B -> C -> D)
          if (
            prevWasNonText &&
            m.index === 0 &&
            segments.length > 0 &&
            letter.charCodeAt(0) <= segments[segments.length - 1].label.charCodeAt(0)
          ) {
            continue;
          }
          if (m.index > lastIdx && currentSeg) {
            currentSeg.blocks.push({
              ...blk,
              text: blk.text.slice(lastIdx, m.index),
            });
          }
          const isSpecialHighlight =
            Boolean(blk.underline) ||
            Boolean(tok.highlight) ||
            (Boolean(tok.color) && /^(FF0000|C00000|E53935|D32F2F)$/i.test(tok.color || ''));
          currentSeg = {
            label: letter,
            blocks: [],
            labelHasUnderlineOrRed: isSpecialHighlight,
          };
          segments.push(currentSeg);
          lastIdx = m.index + m[0].length;
          matchedAny = true;
        }
        if (!matchedAny) {
          if (currentSeg) currentSeg.blocks.push(blk);
        } else if (lastIdx < blk.text.length && currentSeg) {
          currentSeg.blocks.push({
            ...blk,
            text: blk.text.slice(lastIdx),
          });
        }
        prevWasNonText = false;
      } else {
        if (currentSeg) {
          currentSeg.blocks.push(blk);
        }
        prevWasNonText = true;
      }
    }

    if (segments.length === 0) return null;

    const highlighted = segments.filter((s) => s.labelHasUnderlineOrRed);
    const inlineStyledCorrect =
      highlighted.length === 1 ? highlighted[0].label : undefined;

    return {
      choices: segments.map((s) => ({
        label: s.label,
        blocks: trimBlocksWhitespace(s.blocks),
      })),
      inlineStyledCorrect,
    };
  };

  /**
   * Splits a paragraph's blocks into sub-statements a), b), c), d) if it starts with `[a-d])`
   * (also handles mid-paragraph `b)` right after a formula like in Phần IV Câu 1!).
   */
  const tryExtractSubStatementsFromParagraph = (
    blocks: ContentBlock[],
    plainText: string
  ): SubStatementItem[] | null => {
    if (!/^[a-d]\s*[).]/i.test(plainText)) return null;

    const items: SubStatementItem[] = [];
    let current: SubStatementItem | null = null;

    for (const blk of blocks) {
      if (blk.type === 'text') {
        const re = /(?:^|\t|\n|\s{2,}|(?<=^))([a-d])\s*[).]\s*/gi;
        // Also detect `b)` immediately at start of a text run that follows a formula block!
        let lastIdx = 0;
        let m: RegExpExecArray | null;
        let matched = false;
        while ((m = re.exec(blk.text)) !== null) {
          const letter = m[1].toLowerCase();
          if (m.index > lastIdx && current) {
            current.blocks.push({ ...blk, text: blk.text.slice(lastIdx, m.index) });
          }
          current = { label: letter, blocks: [] };
          items.push(current);
          lastIdx = m.index + m[0].length;
          matched = true;
        }
        if (!matched) {
          if (current) current.blocks.push(blk);
        } else if (lastIdx < blk.text.length && current) {
          current.blocks.push({ ...blk, text: blk.text.slice(lastIdx) });
        }
      } else if (current) {
        current.blocks.push(blk);
      }
    }

    if (items.length === 0) return null;
    return items.map((it) => ({
      label: it.label,
      blocks: trimBlocksWhitespace(it.blocks),
    }));
  };

  // Pending images encountered outside any question (either shared group image or orphan image)
  const pendingImages: string[] = [];

  for (let idx = startIndex; idx < bodyItems.length; idx++) {
    const item = bodyItems[idx];

    if (item.kind === 'tbl') {
      if (inAnswerTableZone || inEndOfDocAnswerZone) {
        parseAnswerTable(item, inEndOfDocAnswerZone ? null : currentSection);
        inAnswerTableZone = false;
        continue;
      }

      // Check if table itself looks like an answer key table (MCQ, True/False, or Short Answer)
      const flatTbl = item.plainRows.map((r) => r.join(' ')).join(' ');
      const isTfAnswerTbl =
        item.plainRows.length >= 2 &&
        item.plainRows[0].some((c) => /^Câu\s*\d+/i.test(c)) &&
        item.plainRows
          .slice(1)
          .some((r) => r.some((c) => /^[a-d]\s*[).:\-]?\s*(?:Đúng|Sai|Đ|S)\b/i.test(c)));
      const isSaAnswerTbl =
        item.plainRows.length === 2 &&
        /^Câu\b/i.test(item.plainRows[0]?.[0] || '') &&
        /^(?:Đáp\s*(?:số|án)|Kết\s*quả)/i.test(item.plainRows[1]?.[0] || '');
      const isMcqAnswerTbl =
        /^\s*(?:Câu\s*\d+\b|\d+\s*[.:\-]\s*[A-D]\b)/i.test(flatTbl) &&
        (/^[1-9]\d*\s*[.:\-]\s*[A-D]\b/.test(item.plainRows[0]?.[0] || '') ||
          /^Đáp\s*(?:số|án)/i.test(item.plainRows[1]?.[0] || ''));

      if (isTfAnswerTbl || isSaAnswerTbl || isMcqAnswerTbl) {
        parseAnswerTable(item, currentSection);
        continue;
      }

      // Check if table inside an MCQ question is a borderless layout table for options A, B, C, D
      if (currentQuestion && !inSolution && currentQuestion.questionType === 'multiple_choice') {
        const allCells = item.rows.flat();
        const optionMatches = allCells
          .map((c) => {
            const txt = blocksToPlainText(c.blocks).trim();
            const m = txt.match(/^([A-D])\s*\.\s*/);
            return m ? { label: m[1], cell: c } : null;
          })
          .filter(Boolean) as Array<{ label: string; cell: TableCellData }>;

        if (optionMatches.length >= 2) {
          for (const om of optionMatches) {
            const stripped = trimBlocksWhitespace(om.cell.blocks);
            if (stripped.length > 0 && stripped[0].type === 'text') {
              stripped[0] = {
                ...stripped[0],
                text: stripped[0].text.replace(/^[A-D]\s*\.\s*/, ''),
              };
            }
            currentQuestion.choices.push({
              label: om.label,
              blocks: trimBlocksWhitespace(stripped),
            });
          }
          continue;
        }
      }

      // Otherwise attach table as a structured ContentBlock to current question / rubric / group
      const tableBlock: ContentBlock = { type: 'table', rows: item.rows };
      if (currentQuestion) {
        if (inSolution) {
          currentQuestion.answerKey.rubricBlocks.push(tableBlock);
        } else {
          currentQuestion.stemBlocks.push(tableBlock);
        }
      } else if (currentGroup) {
        currentGroup.promptBlocks.push(tableBlock);
      } else if (currentSection) {
        currentSection.sharedStemBlocks.push(tableBlock);
      }
      continue;
    }

    // Paragraph item
    const p = item;
    const plain = p.plainText;
    const hasImages = p.blocks.some((b) => b.type === 'image' || b.type === 'tikz');

    if (!plain && !hasImages) continue;

    // End of exam marker or teacher note at bottom
    if (/^-{3,}\s*HẾT\s*-{3,}$|^HẾT\.?$/i.test(plain)) {
      currentQuestion = null;
      inSolution = false;
      continue;
    }
    if (/^Ghi\s*chú\s*dành\s*cho\s*giáo\s*viên/i.test(plain)) {
      teacherNote = (teacherNote ? `${teacherNote}\n` : '') + plain;
      currentQuestion = null;
      inSolution = false;
      continue;
    }

    // End-of-document answer key heading
    if (/^(?:ĐÁP\s*ÁN\s*VÀ\s*HƯỚNG\s*DẪN\s*CHẤM|HƯỚNG\s*DẪN\s*CHẤM(?:\s*VÀ\s*BIỂU\s*ĐIỂM)?)$/i.test(plain)) {
      inEndOfDocAnswerZone = true;
      currentQuestion = null;
      inSolution = false;
      continue;
    }

    // Pre-section metadata paragraphs
    if (sections.length === 0 && questions.length === 0) {
      applyMetadataHeuristics(plain);
      if (
        !title &&
        /(?:ĐỀ\s*(?:ÔN\s*TẬP|KIỂM\s*TRA|THI|KHẢO\s*SÁT|MINH\s*HỌA|PHÁT\s*TRIỂN)|CHUYÊN\s*ĐỀ|PHIẾU\s*(?:HỌC\s*TẬP|BÀI\s*TẬP)|BÀI\s*TẬP\s*(?:ÔN\s*TẬP|CHƯƠNG))/i.test(
          plain
        ) &&
        !/^PHẦN\s/i.test(plain)
      ) {
        const cleanedTitle = plain
          .replace(/^\s*ĐÁP\s*ÁN\s+/i, '')
          .replace(/\[\s*MÃ\s*ĐỀ\s*:[^\]]+\]/gi, '')
          .trim();
        if (cleanedTitle) {
          title = cleanedTitle;
          const chMatch = cleanedTitle.match(/^CHUYÊN\s*ĐỀ\s*[:\-–]\s*(.+)$/i);
          if (chMatch && (topic === 'Chưa phân loại' || topic === 'Ôn tập tổng hợp')) {
            topic = chMatch[1]
              .replace(/\s*[-–]\s*TOÁN\s*\d+\s*$/i, '')
              .trim();
          }
          continue;
        }
      }
    }

    // Section Header Check
    const newSec = detectSectionHeader(plain);
    if (newSec) {
      sections.push(newSec);
      currentSection = newSec;
      currentGroup = null;
      groupRemainingCount = 0;
      currentQuestion = null;
      inSolution = false;
      inAnswerTableZone = false;
      continue;
    }

    // Section-level BẢNG ĐÁP ÁN / LỜI GIẢI CHI TIẾT markers (e.g. "BẢNG ĐÁP ÁN (CÂU 13 – CÂU 14)", "HƯỚNG DẪN GIẢI CHI TIẾT PHẦN II")
    if (/^BẢNG\s*ĐÁP\s*ÁN(?:\s*\([^)]*\)|\s*PHẦN\s*[IVX1-4]+|\s*[:.\-–].*)?$/i.test(plain)) {
      inAnswerTableZone = true;
      currentQuestion = null;
      inSolution = false;
      continue;
    }
    if (
      /^(?:LỜI\s*GIẢI|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM))(?:\s*CHI\s*TIẾT)?(?:\s*PHẦN\s*[IVX1-4]+)?(?:\s*[:.])?$/i.test(
        plain
      ) &&
      !currentQuestion
    ) {
      inAnswerTableZone = false;
      inSolution = false;
      continue;
    }
    if (/^(?:LỜI\s*GIẢI|HƯỚNG\s*DẪN\s*(?:GIẢI|CHẤM))\s*CHI\s*TIẾT(?:\s*PHẦN\s*[IVX1-4]+)?(?:\s*[:.])?$/i.test(plain)) {
      inAnswerTableZone = false;
      inSolution = false;
      continue;
    }

    // Scoring instruction line right under section header (e.g. "Điểm mỗi câu: đúng 1 ý đạt 0,1 điểm...")
    if (
      currentSection &&
      !currentQuestion &&
      /^Điểm\s*mỗi\s*câu|^Học\s*sinh\s*trả\s*lời\s*từ\s*câu/i.test(plain)
    ) {
      currentSection.instructions =
        (currentSection.instructions ? `${currentSection.instructions}\n` : '') + plain;
      continue;
    }

    // Shared Question Group / Shared Figure Stem Detection (Section 5.2)
    // E.g. "Dựa vào hình vẽ sau để trả lời các câu 5 và 6:" or "[NHÓM CÂU 5-6]"
    const groupMatch =
      plain.match(/^\[\s*NHÓM\s*CÂU\s*(\d+)\s*[-–,]\s*(\d+)\s*\]\s*(.*)$/i) ||
      plain.match(
        /^(?:Dựa\s*vào|Cho\s*(?:hình\s*vẽ|biểu\s*đồ|bảng\s*số\s*liệu|thông\s*tin))[\s\S]*?(?:trả\s*lời|dùng\s*cho)\s*(?:các\s*)?câu\s*(\d+)\s*(?:và|đến|[-–,])\s*(?:câu\s*)?(\d+)/i
      );
    if (groupMatch && !inSolution) {
      const sec = ensureSection();
      const startQ = Number(groupMatch[1]);
      const endQ = Number(groupMatch[2]);
      const count = Math.max(2, endQ - startQ + 1);
      const grpBlocks: ContentBlock[] = [];
      while (pendingImages.length > 0) {
        const aid = pendingImages.shift()!;
        grpBlocks.push({ type: 'image', assetId: aid, alt: 'Hình dùng chung cho nhóm câu' });
      }
      grpBlocks.push(...p.blocks);
      const grp: ExtractedQuestionGroup = {
        tempId: `grp_${groups.length + 1}`,
        sectionTempId: sec.tempId,
        title: `Thông tin / Hình dùng chung (Câu ${startQ} – Câu ${endQ})`,
        promptBlocks: trimBlocksWhitespace(grpBlocks),
        orderIndex: groups.length,
      };
      groups.push(grp);
      currentGroup = grp;
      groupRemainingCount = count;
      currentQuestion = null;
      for (const b of grp.promptBlocks) {
        if (b.type === 'image') {
          const a = assets.find((x) => x.tempId === b.assetId);
          if (a) a.linkedGroupTempId = grp.tempId;
        }
      }
      continue;
    }

    // Detect Question Start:
    // Case 1: Word numbering list (`numId` in `numberingInfo.questionNumIds` and `ilvl === '0'`, or `pStyle === 'ListParagraph'` with `ilvl === '0'` when not inside solution)
    const isNumberedQuestion =
      Boolean(p.numId) &&
      (p.ilvl === '0' || !p.ilvl) &&
      (numberingInfo.questionNumIds.has(p.numId!) ||
        (p.pStyle === 'ListParagraph' && !/^[a-d]\s*[).]/i.test(plain)));

    // Case 2: Explicit text prefix "Câu 1." / "Câu 19 (1,0 điểm)." / "Bài 1 (1,5 điểm):"
    const explicitQMatch = plain.match(
      /^(?:Câu|Bài)\s*(\d+)\s*(?:\(\s*(\d+(?:[.,]\d+)?)\s*điểm\s*\)\s*)?[.:]\s*([\s\S]*)$/i
    );

    if (isNumberedQuestion || explicitQMatch) {
      const sec = ensureSection();
      globalQCounter++;
      const prevSecCount = sectionQCounters.get(sec.tempId) || 0;
      const secQNum = prevSecCount + 1;
      sectionQCounters.set(sec.tempId, secQNum);
      const explicitQNum = explicitQMatch ? Number(explicitQMatch[1]) : null;

      let stemBlocks = [...p.blocks];
      // Strip explicit "Câu X." or "Câu X ($1,0$ điểm)." prefix from stemBlocks so we render clean consistent badges
      if (explicitQMatch) {
        if (explicitQMatch[2]) {
          // Points appeared inside prefix before `.` (may span text + formula($1,0$) + text(` điểm). `))
          for (let bIdx = 0; bIdx < Math.min(stemBlocks.length, 5); bIdx++) {
            const sb = stemBlocks[bIdx];
            if (sb.type === 'text') {
              const closeMatch = sb.text.match(/điểm\s*\)\s*[.:]\s*/i);
              if (closeMatch && closeMatch.index !== undefined) {
                const restTxt = sb.text.slice(closeMatch.index + closeMatch[0].length);
                stemBlocks = [
                  ...(restTxt ? [{ ...sb, text: restTxt }] : []),
                  ...stemBlocks.slice(bIdx + 1),
                ];
                break;
              }
            }
          }
        } else if (stemBlocks.length > 0 && stemBlocks[0].type === 'text') {
          stemBlocks[0] = {
            ...stemBlocks[0],
            text: stemBlocks[0].text.replace(/^(?:Câu|Bài)\s*\d+\s*[.:]\s*/i, ''),
          };
        }
      }

      // Check if stem starts with explicit points like "(1,0 điểm) Thực hiện..." or captured in "Câu 19 (1,0 điểm)."
      let qPoints = sec.pointsPerQuestion;
      if (explicitQMatch?.[2]) {
        qPoints = Number(explicitQMatch[2].replace(',', '.'));
      } else {
        const stemPlain = blocksToPlainText(stemBlocks).trim();
        const ptPrefixMatch = stemPlain.match(/^\(\s*(\d+(?:[.,]\d+)?)\s*điểm\s*\)\s*/i);
        if (ptPrefixMatch) {
          qPoints = Number(ptPrefixMatch[1].replace(',', '.'));
        }
      }

      let attachedGroupId: string | null = null;
      if (currentGroup && groupRemainingCount > 0) {
        attachedGroupId = currentGroup.tempId;
        groupRemainingCount--;
        if (groupRemainingCount <= 0) {
          currentGroup = null;
        }
      }

      const qTempId = `q_${globalQCounter}`;
      for (const b of stemBlocks) {
        if (b.type === 'image') {
          const a = assets.find((x) => x.tempId === b.assetId);
          if (a) a.linkedQuestionTempId = qTempId;
        }
      }

      currentQuestion = {
        tempId: qTempId,
        sectionTempId: sec.tempId,
        groupTempId: attachedGroupId,
        questionNumber: explicitQNum || globalQCounter,
        sectionQuestionNumber: secQNum,
        questionLabel: explicitQNum ? `Câu ${explicitQNum}` : `Câu ${secQNum}`,
        questionType: sec.defaultQuestionType,
        points: qPoints,
        orderIndex: questions.length,
        isRequired: sec.defaultQuestionType !== 'essay',
        stemBlocks: trimBlocksWhitespace(stemBlocks),
        choices: [],
        statements: [],
        answerHint:
          sec.defaultQuestionType === 'short_answer'
            ? 'Chỉ điền số kết quả (chấp nhận cả dấu phẩy "," hoặc dấu chấm "." thập phân).'
            : null,
        needsReview: false,
        reviewNote: null,
        answerKey: {
          rubricBlocks: [],
        },
      };
      questions.push(currentQuestion);
      inSolution = false;
      inAnswerTableZone = false;
      continue;
    }

    // Inside a Question: check if entering `Lời giải` / `Hướng dẫn giải`
    if (
      currentQuestion &&
      /^(?:Lời\s*giải|Hướng\s*dẫn\s*(?:giải|chấm))(?:\s*[:.])?$/i.test(plain)
    ) {
      inSolution = true;
      continue;
    }

    // Also handle inline `Đáp án: A` or `Đáp số: 9` lines
    if (currentQuestion && inSolution) {
      // Auto-recover question chart/figure placed right after "Lời giải" (e.g. es2.png in 26_27_CKI where stem says "dưới đây" / "như hình vẽ" and image name does NOT end in _da)
      const isPureFigurePara =
        !plain &&
        p.blocks.length > 0 &&
        p.blocks.every((b) => b.type === 'image' || b.type === 'tikz');
      if (isPureFigurePara && currentQuestion.answerKey.rubricBlocks.length === 0) {
        const stemHasFigure = currentQuestion.stemBlocks.some(
          (b) => b.type === 'image' || b.type === 'tikz'
        );
        const stemTxt = blocksToPlainText(currentQuestion.stemBlocks);
        const stemMentionsBelowOrFig =
          /dưới\s*đây|như\s*hình\s*vẽ|ở\s*hình\s*bên|hình\s*vẽ\s*(?:bên|sau|dưới)/i.test(stemTxt);
        const firstAsset =
          p.blocks[0].type === 'image'
            ? assets.find((x) => x.tempId === (p.blocks[0] as Extract<ContentBlock, { type: 'image' }>).assetId)
            : null;
        const explicitlySolutionFigure = Boolean(
          firstAsset && /_da(?:\.\w+)?$/i.test(firstAsset.originalName)
        );

        if (!stemHasFigure && stemMentionsBelowOrFig && !explicitlySolutionFigure) {
          for (const b of p.blocks) {
            if (b.type === 'image') {
              const a = assets.find((x) => x.tempId === b.assetId);
              if (a) {
                a.assetType = 'question_image';
                a.linkedQuestionTempId = currentQuestion.tempId;
              }
            }
          }
          currentQuestion.stemBlocks.push({ type: 'line_break' }, ...p.blocks);
          continue;
        }
      }

      // Mark any images in solution as rubric_image so they don't show as unassigned
      for (const b of p.blocks) {
        if (b.type === 'image') {
          const a = assets.find((x) => x.tempId === b.assetId);
          if (a) {
            a.assetType = 'rubric_image';
            a.linkedQuestionTempId = currentQuestion.tempId;
          }
        }
      }

      if (currentQuestion.answerKey.rubricBlocks.length > 0) {
        currentQuestion.answerKey.rubricBlocks.push({ type: 'line_break' });
      }
      currentQuestion.answerKey.rubricBlocks.push(...p.blocks);

      // Extract solution verification clues:
      // 1. MCQ: "Chọn B" / "Đáp án: B"
      if (currentQuestion.questionType === 'multiple_choice') {
        const cm = plain.match(/^(?:Chọn|Đáp\s*án(?:\s*đúng)?(?:\s*là)?)\s*[:\-]?\s*([A-D])\b/i);
        if (cm) {
          const letter = cm[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
          if (!currentQuestion.answerKey.correctChoice) {
            currentQuestion.answerKey.correctChoice = letter;
          } else if (currentQuestion.answerKey.correctChoice !== letter) {
            currentQuestion.needsReview = true;
            currentQuestion.reviewNote = `Bảng đáp án (${currentQuestion.answerKey.correctChoice}) và Lời giải (Chọn ${letter}) không khớp nhau.`;
          }
        }
      }

      // 2. True/False: "a) Đúng." / "b) Sai."
      if (currentQuestion.questionType === 'true_false') {
        const tfm = plain.match(/^([a-d])\s*[).]\s*(Đúng|Sai)(?=$|\s|[.,;:)])/i);
        if (tfm) {
          const key = tfm[1].toLowerCase() as 'a' | 'b' | 'c' | 'd';
          const isTrue = /^Đúng$/i.test(tfm[2]);
          const map = currentQuestion.answerKey.trueFalseKeys || ({} as Record<'a' | 'b' | 'c' | 'd', boolean>);
          map[key] = isTrue;
          currentQuestion.answerKey.trueFalseKeys = map;
        }
      }

      // 3. Short Answer: "Đáp số: 9" / "Đáp án: -63"
      if (currentQuestion.questionType === 'short_answer') {
        const sam = plain.match(/^(?:Đáp\s*(?:số|án)|Kết\s*quả)\s*[:\-]\s*(.+)$/i);
        if (sam) {
          const val = sam[1].replace(/\.$/, '').trim();
          if (val) {
            const existing = currentQuestion.answerKey.acceptedShortAnswers || [];
            if (!existing.includes(val)) existing.push(val);
            currentQuestion.answerKey.acceptedShortAnswers = existing;
          }
        }
      }
      continue;
    }

    // Active Question body (not in solution!)
    if (currentQuestion && !inSolution) {
      // Link any images inside this paragraph to currentQuestion
      for (const b of p.blocks) {
        if (b.type === 'image') {
          const a = assets.find((x) => x.tempId === b.assetId);
          if (a) a.linkedQuestionTempId = currentQuestion.tempId;
        }
      }

      // Check inline `[ĐÁP ÁN: ...]` in question-only templates
      const inlineAnsMatch = plain.match(/^\[\s*ĐÁP\s*(?:ÁN|SỐ)\s*:\s*([^\]]+)\]\s*$/i);
      if (inlineAnsMatch) {
        const rawAns = inlineAnsMatch[1].trim();
        if (currentQuestion.questionType === 'multiple_choice' && /^[A-D]$/i.test(rawAns)) {
          currentQuestion.answerKey.correctChoice = rawAns.toUpperCase() as 'A' | 'B' | 'C' | 'D';
        } else if (currentQuestion.questionType === 'short_answer') {
          currentQuestion.answerKey.acceptedShortAnswers = rawAns
            .split(/[;|]/)
            .map((s) => s.trim())
            .filter(Boolean);
        }
        continue;
      }

      if (currentQuestion.questionType === 'multiple_choice') {
        const extractedChoices = tryExtractChoicesFromParagraph(p);
        if (extractedChoices) {
          currentQuestion.choices.push(...extractedChoices.choices);
          if (
            extractedChoices.inlineStyledCorrect &&
            !currentQuestion.answerKey.correctChoice
          ) {
            currentQuestion.answerKey.correctChoice = extractedChoices.inlineStyledCorrect;
          }
          continue;
        }
      }

      if (currentQuestion.questionType === 'true_false') {
        const subItems = tryExtractSubStatementsFromParagraph(p.blocks, plain);
        if (subItems) {
          currentQuestion.statements.push(...subItems);
          continue;
        }
      }

      if (currentQuestion.questionType === 'essay') {
        const subItems = tryExtractSubStatementsFromParagraph(p.blocks, plain);
        if (subItems && subItems.length >= 2) {
          // Split multi-part inline `a) ... b) ...` onto clean lines while keeping exact order in stemBlocks!
          for (let sIdx = 0; sIdx < subItems.length; sIdx++) {
            currentQuestion.stemBlocks.push({ type: 'line_break' });
            currentQuestion.stemBlocks.push({
              type: 'text',
              text: `${subItems[sIdx].label}) `,
              bold: true,
            });
            currentQuestion.stemBlocks.push(...subItems[sIdx].blocks);
          }
          continue;
        }
      }

      // Otherwise append to question stemBlocks (continuation paragraph or figure paragraph!)
      if (currentQuestion.stemBlocks.length > 0) {
        currentQuestion.stemBlocks.push({ type: 'line_break' });
      }
      currentQuestion.stemBlocks.push(...p.blocks);
      continue;
    }

    // Outside any question: check if paragraph has unassigned images
    if (hasImages) {
      for (const b of p.blocks) {
        if (b.type === 'image') {
          pendingImages.push(b.assetId);
        }
      }
    }
  }

  // Any remaining pendingImages that were never consumed by a group or question -> mark unassigned_image!
  for (const orphanAssetId of pendingImages) {
    const asset = assets.find((a) => a.tempId === orphanAssetId);
    if (asset && !asset.linkedQuestionTempId && !asset.linkedGroupTempId) {
      asset.assetType = 'unassigned_image';
      warnings.push({
        code: 'UNASSIGNED_IMAGE',
        severity: 'warning',
        message: `Hình ảnh "${asset.originalName}" chưa xác định được thuộc câu hỏi nào. Giáo viên vui lòng chọn câu liên kết trong màn hình Xem trước.`,
        assetId: asset.tempId,
      });
    }
  }

  // =========================================================================
  // MERGE ANSWER TABLES WITH QUESTIONS & RUN STRICT QUALITY CHECKS
  // =========================================================================
  for (const q of questions) {
    const secMcq = mcqTableAnswers.get(q.sectionTempId);
    const secTf = tfTableAnswers.get(q.sectionTempId);
    const secSa = saTableAnswers.get(q.sectionTempId);

    if (q.questionType === 'multiple_choice') {
      const tblAns =
        secMcq?.get(q.sectionQuestionNumber) ??
        secMcq?.get(q.questionNumber) ??
        globalMcqAnswers.get(q.questionNumber) ??
        globalMcqAnswers.get(q.sectionQuestionNumber);

      if (tblAns) {
        if (q.answerKey.correctChoice && q.answerKey.correctChoice !== tblAns) {
          q.needsReview = true;
          q.reviewNote = `Đáp án trong Bảng đáp án (${tblAns}) khác với Lời giải (${q.answerKey.correctChoice}).`;
          warnings.push({
            code: 'ANSWER_KEY_MISMATCH',
            severity: 'warning',
            questionLabel: `${q.questionLabel} (${sections.find((s) => s.tempId === q.sectionTempId)?.partLabel || ''})`,
            message: `${q.questionLabel}: Đáp án giữa Bảng đáp án (${tblAns}) và Lời giải (${q.answerKey.correctChoice}) không khớp.`,
          });
        }
        q.answerKey.correctChoice = tblAns;
      }

      if (q.choices.length < 4) {
        q.needsReview = true;
        q.reviewNote = `Câu trắc nghiệm chỉ đọc được ${q.choices.length}/4 phương án lựa chọn.`;
        warnings.push({
          code: 'INCOMPLETE_CHOICES',
          severity: 'warning',
          questionLabel: q.questionLabel,
          message: `${q.questionLabel}: Chỉ tách được ${q.choices.length}/4 phương án A, B, C, D.`,
        });
      }

      if (!q.answerKey.correctChoice) {
        q.needsReview = true;
        q.reviewNote =
          (q.reviewNote ? `${q.reviewNote} ` : '') + 'Chưa có đáp án đúng (A/B/C/D).';
        warnings.push({
          code: 'MISSING_ANSWER_KEY',
          severity: 'warning',
          questionLabel: q.questionLabel,
          message: `${q.questionLabel}: Chưa tìm thấy đáp án đúng (A/B/C/D).`,
        });
      }
    } else if (q.questionType === 'true_false') {
      const tblTf =
        secTf?.get(q.sectionQuestionNumber) ??
        secTf?.get(q.questionNumber) ??
        tfTableAnswers.get('global')?.get(q.questionNumber);

      if (tblTf) {
        if (q.answerKey.trueFalseKeys) {
          for (const k of ['a', 'b', 'c', 'd'] as const) {
            if (
              tblTf[k] !== undefined &&
              q.answerKey.trueFalseKeys[k] !== undefined &&
              tblTf[k] !== q.answerKey.trueFalseKeys[k]
            ) {
              q.needsReview = true;
              q.reviewNote = `Mệnh đề ${k}) có đáp án không khớp giữa Bảng đáp án và Lời giải.`;
              warnings.push({
                code: 'TF_ANSWER_MISMATCH',
                severity: 'warning',
                questionLabel: q.questionLabel,
                message: `${q.questionLabel} ý ${k}): Bảng đáp án và Lời giải không khớp.`,
              });
            }
          }
        }
        q.answerKey.trueFalseKeys = {
          ...(q.answerKey.trueFalseKeys || {}),
          ...tblTf,
        } as Record<'a' | 'b' | 'c' | 'd', boolean>;
      }

      if (q.statements.length < 4) {
        q.needsReview = true;
        q.reviewNote = `Câu Đúng/Sai chỉ đọc được ${q.statements.length}/4 mệnh đề a, b, c, d.`;
        warnings.push({
          code: 'INCOMPLETE_STATEMENTS',
          severity: 'warning',
          questionLabel: q.questionLabel,
          message: `${q.questionLabel} (Đúng/Sai): Chỉ tách được ${q.statements.length}/4 mệnh đề a, b, c, d.`,
        });
      }

      const tfKeys = q.answerKey.trueFalseKeys;
      if (
        !tfKeys ||
        (['a', 'b', 'c', 'd'] as const).some((k) => typeof tfKeys[k] !== 'boolean')
      ) {
        q.needsReview = true;
        q.reviewNote =
          (q.reviewNote ? `${q.reviewNote} ` : '') + 'Thiếu đáp án Đúng/Sai cho đủ 4 ý a, b, c, d.';
        warnings.push({
          code: 'MISSING_TF_KEY',
          severity: 'warning',
          questionLabel: q.questionLabel,
          message: `${q.questionLabel} (Đúng/Sai): Thiếu đáp án Đúng/Sai cho một hoặc nhiều ý.`,
        });
      }
    } else if (q.questionType === 'short_answer') {
      const tblSa =
        secSa?.get(q.sectionQuestionNumber) ??
        secSa?.get(q.questionNumber) ??
        saTableAnswers.get('global')?.get(q.questionNumber);

      if (tblSa && tblSa.length > 0) {
        const merged = new Set<string>([
          ...tblSa,
          ...(q.answerKey.acceptedShortAnswers || []),
        ]);
        q.answerKey.acceptedShortAnswers = Array.from(merged);
      }

      if (!q.answerKey.acceptedShortAnswers || q.answerKey.acceptedShortAnswers.length === 0) {
        q.needsReview = true;
        q.reviewNote = 'Chưa có đáp số chuẩn cho câu Trả lời ngắn.';
        warnings.push({
          code: 'MISSING_SHORT_ANSWER_KEY',
          severity: 'warning',
          questionLabel: q.questionLabel,
          message: `${q.questionLabel} (Trả lời ngắn): Chưa tìm thấy đáp số chuẩn.`,
        });
      }
    }

    // Check formula review flags inside question blocks
    const allQBlocks: ContentBlock[] = [
      ...q.stemBlocks,
      ...q.choices.flatMap((c) => c.blocks),
      ...q.statements.flatMap((s) => s.blocks),
    ];
    if (allQBlocks.some((b) => b.type === 'formula' && b.needsReview)) {
      q.needsReview = true;
      q.reviewNote =
        (q.reviewNote ? `${q.reviewNote} ` : '') +
        'Có công thức Toán đặc biệt cần giáo viên kiểm tra hiển thị.';
      warnings.push({
        code: 'FORMULA_NEEDS_REVIEW',
        severity: 'warning',
        questionLabel: q.questionLabel,
        message: `${q.questionLabel}: Có công thức được trích xuất dạng ảnh dự phòng, cần giáo viên đối chiếu.`,
      });
    }

    // Check missing referenced figure ("như hình vẽ", "ở hình bên", "hình vẽ bên")
    const combinedText = blocksToPlainText(allQBlocks);
    const hasOwnImage = allQBlocks.some((b) => b.type === 'image' || b.type === 'tikz');
    const grp = q.groupTempId ? groups.find((g) => g.tempId === q.groupTempId) : null;
    const hasGroupImage = grp
      ? grp.promptBlocks.some((b) => b.type === 'image' || b.type === 'tikz')
      : false;

    if (
      /như\s*hình\s*vẽ|ở\s*hình\s*bên|hình\s*vẽ\s*(?:bên|sau|dưới)|hình\s*minh\s*họa\s*bên/i.test(
        combinedText
      ) &&
      !hasOwnImage &&
      !hasGroupImage
    ) {
      const secPart = sections.find((s) => s.tempId === q.sectionTempId)?.partLabel || '';
      q.needsReview = true;
      q.reviewNote =
        (q.reviewNote ? `${q.reviewNote} ` : '') +
        'Nội dung câu hỏi nhắc tới "hình vẽ" nhưng không tìm thấy ảnh nhúng trong câu này.';
      warnings.push({
        code: 'MISSING_REFERENCED_FIGURE',
        severity: 'warning',
        questionLabel: `${secPart} - ${q.questionLabel}`,
        message: `${secPart} - ${q.questionLabel}: Đề bài có cụm từ nhắc tới hình vẽ nhưng file Word chưa nhúng ảnh ở câu này. Giáo viên vui lòng kiểm tra.`,
      });
    }
  }

  if (questions.length === 0) {
    throw new Error(
      `Không tách được câu hỏi nào từ tệp "${originalFilename}". Vui lòng kiểm tra tệp có đúng mẫu đề Toán chuẩn hóa (.docx) không.`
    );
  }

  const detectedCls = detectExamClassification({
    filename: originalFilename,
    relativePath,
    headerAndTitleText: `${schoolHeader}\n${title}\n${collectedHeaderLines.join('\n')}`,
    catalog,
  });

  const finalGrade = detectedCls.grade || grade || '';
  const contentCategory = detectedCls.contentCategory;
  const periodicTerm = detectedCls.periodicTerm;
  const chapterName = detectedCls.chapterName;
  const lessonName = detectedCls.lessonName;

  if (!examCode) {
    let rawSlug =
      baseFilenameCode
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || `DE_TOAN_${Date.now()}`;
    // Prevent cross-grade collisions on generic filenames like "De_Phat_Trien_04_Dap_an.docx"
    const alreadyHasGradeInSlug = /^(?:[DSHT]|TOAN)?_?(?:1[0-2]|[6-9])(?:C\d|_)/i.test(rawSlug);
    if (!alreadyHasGradeInSlug && finalGrade) {
      const termPart = periodicTerm ? `_${periodicTerm}` : '';
      rawSlug = `TOAN${finalGrade}${termPart}_${rawSlug}`;
    }
    examCode = rawSlug.toUpperCase().slice(0, 56);
  }

  if (contentCategory === 'periodic' && periodicTerm) {
    semester = PERIODIC_TERM_LABELS[periodicTerm];
    if (topic === 'Chưa phân loại') {
      topic = PERIODIC_TERM_LABELS[periodicTerm];
    }
  } else if (contentCategory === 'regular') {
    if (semester === 'Chưa phân loại') {
      semester = 'Ôn tập thường xuyên';
    }
    topic = lessonName || chapterName || (topic !== 'Chưa phân loại' ? topic : 'Ôn tập thường xuyên');
  }

  if (!title) {
    title =
      baseFilenameCode.replace(/[_-]+/g, ' ').trim() ||
      (finalGrade ? `Đề Toán Khối ${finalGrade}` : 'Đề Toán mới');
  }

  const hasEssay = questions.some((q) => q.questionType === 'essay');
  const totalPoints = Number(
    questions.reduce((acc, q) => acc + (Number.isFinite(q.points) ? q.points : 0), 0).toFixed(2)
  );

  // Count formulas, figures (including LaTeX TikZ figures), tables, answer keys, rubrics across the exam
  let formulaCount = 0;
  let tableCount = 0;
  let tikzFigureCount = 0;
  let externalFigureCount = 0;
  const countBlocksStats = (blks: ContentBlock[]) => {
    for (const b of blks) {
      if (b.type === 'formula') formulaCount++;
      else if (b.type === 'tikz') tikzFigureCount++;
      else if (b.type === 'image' && b.externalUrl && !b.assetId) externalFigureCount++;
      else if (b.type === 'table') {
        tableCount++;
        for (const row of b.rows) {
          for (const cell of row) countBlocksStats(cell.blocks);
        }
      }
    }
  };
  for (const s of sections) countBlocksStats(s.sharedStemBlocks);
  for (const g of groups) countBlocksStats(g.promptBlocks);
  let answeredQuestionCount = 0;
  let rubricQuestionCount = 0;
  for (const q of questions) {
    countBlocksStats(q.stemBlocks);
    for (const c of q.choices) countBlocksStats(c.blocks);
    for (const st of q.statements) countBlocksStats(st.blocks);
    countBlocksStats(q.answerKey.rubricBlocks);
    if (q.answerKey.rubricBlocks.length > 0) rubricQuestionCount++;
    if (
      q.answerKey.correctChoice ||
      (q.answerKey.trueFalseKeys && Object.keys(q.answerKey.trueFalseKeys).length > 0) ||
      (q.answerKey.acceptedShortAnswers && q.answerKey.acceptedShortAnswers.length > 0) ||
      (q.questionType === 'essay' && q.answerKey.rubricBlocks.length > 0)
    ) {
      answeredQuestionCount++;
    }
  }
  const rasterFigureCount = assets.filter(
    (a) =>
      a.assetType === 'question_image' ||
      a.assetType === 'rubric_image' ||
      a.assetType === 'unassigned_image'
  ).length;
  const figureCount = rasterFigureCount + tikzFigureCount + externalFigureCount;

  return {
    examCode,
    title,
    subject,
    grade: finalGrade,
    contentCategory,
    periodicTerm,
    chapterName,
    lessonName,
    semester,
    topic,
    durationMinutes,
    schoolHeader,
    teacherNote,
    sections,
    groups,
    questions,
    assets,
    warnings,
    hasEssay,
    totalPoints,
    formulaCount,
    figureCount,
    tableCount,
    answeredQuestionCount,
    rubricQuestionCount,
  };
}
