import type {
  ChoiceItem,
  ContentBlock,
  SubStatementItem,
  TableCellData,
} from './types';

/**
 * Trích xuất FILE_ID từ mọi dạng liên kết chia sẻ ảnh Google Drive:
 * - https://drive.google.com/file/d/<FILE_ID>/view?usp=sharing
 * - https://drive.google.com/open?id=<FILE_ID>
 * - https://drive.google.com/uc?export=view&id=<FILE_ID>
 * - https://drive.google.com/thumbnail?id=<FILE_ID>&sz=w1600
 * - https://lh3.googleusercontent.com/d/<FILE_ID>
 */
export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const s = rawUrl.trim();
  if (!s) return null;
  const mFile = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (mFile) return mFile[1];
  const mLh3 = s.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (mLh3) return mLh3[1];
  const mQuery = s.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#\s]*?\bid=([a-zA-Z0-9_-]{10,})/i);
  if (mQuery) return mQuery[1];
  return null;
}

export function resolveDisplayImageUrl(
  assetId?: string | null,
  externalUrl?: string | null,
  retryCount = 0
): string {
  const ext = (externalUrl || '').trim();
  if (ext) {
    const driveId = extractGoogleDriveFileId(ext);
    if (driveId) {
      return `/api/drive-image?id=${encodeURIComponent(driveId)}${
        retryCount > 0 ? `&retry=${retryCount}` : ''
      }`;
    }
    if (/^https?:\/\//i.test(ext) || ext.startsWith('/')) {
      return retryCount > 0
        ? `${ext}${ext.includes('?') ? '&' : '?'}retry=${retryCount}`
        : ext;
    }
  }
  if (assetId) {
    return `/api/assets/${assetId}${retryCount > 0 ? `?retry=${retryCount}` : ''}`;
  }
  return '';
}

/**
 * Tách văn bản đơn dòng (có chứa $...$, $$...$$, **đậm**, *nghiêng*) thành mảng ContentBlock[].
 */
export function parseInlineTextToBlocks(raw: string): ContentBlock[] {
  if (!raw) return [];
  const out: ContentBlock[] = [];
  const re =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+(?<!\\)\$|\\\([\s\S]+?\\\)|\*\*[^*\n]+\*\*|(?<!\*)\*[^*\n]+\*(?!\*))/g;

  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    if (m.index > lastIdx) {
      out.push({ type: 'text', text: raw.slice(lastIdx, m.index) });
    }
    const tok = m[0];
    if (tok.startsWith('$$') && tok.endsWith('$$')) {
      const ltx = tok.slice(2, -2).trim();
      if (ltx) out.push({ type: 'formula', latex: ltx, displayMode: true });
    } else if (tok.startsWith('\\[') && tok.endsWith('\\]')) {
      const ltx = tok.slice(2, -2).trim();
      if (ltx) out.push({ type: 'formula', latex: ltx, displayMode: true });
    } else if (tok.startsWith('\\(') && tok.endsWith('\\)')) {
      const ltx = tok.slice(2, -2).trim();
      if (ltx) out.push({ type: 'formula', latex: ltx, displayMode: false });
    } else if (tok.startsWith('$') && tok.endsWith('$')) {
      const ltx = tok.slice(1, -1).trim();
      if (ltx) out.push({ type: 'formula', latex: ltx, displayMode: false });
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      out.push({ type: 'text', text: tok.slice(2, -2), bold: true });
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      out.push({ type: 'text', text: tok.slice(1, -1), italic: true });
    } else {
      out.push({ type: 'text', text: tok });
    }
    lastIdx = m.index + tok.length;
  }
  if (lastIdx < raw.length) {
    out.push({ type: 'text', text: raw.slice(lastIdx) });
  }
  return out;
}

/**
 * Chuyển bảng dạng Markdown Pipe:
 * | Giá trị | 1 | 2 |
 * |---|---|---|
 * | Tần số | 5 | 8 |
 * thành ContentBlock { type: 'table', rows }.
 */
export function parseMarkdownPipeTable(lines: string[]): ContentBlock | null {
  const cleanLines = lines.map((l) => l.trim()).filter(Boolean);
  if (cleanLines.length < 2) return null;

  // Split a Markdown table row on `|` that is NOT inside `$...$` (e.g. `$|x - 1|$`)
  const splitPipeRow = (line: string): string[] => {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    const cells: string[] = [];
    let cur = '';
    let inMath = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '$' && (i === 0 || s[i - 1] !== '\\')) {
        inMath = !inMath;
        cur += ch;
      } else if (ch === '|' && !inMath) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const isSeparatorLine = (cells: string[]) =>
    cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));

  const parsedRows: TableCellData[][] = [];
  let hasHeaderSeparator = false;

  cleanLines.forEach((ln, idx) => {
    const cells = splitPipeRow(ln);
    if (idx === 1 && isSeparatorLine(cells)) {
      hasHeaderSeparator = true;
      return;
    }
    if (isSeparatorLine(cells)) return;
    parsedRows.push(
      cells.map((cellTxt) => ({
        blocks: parseInlineTextToBlocks(cellTxt),
      }))
    );
  });

  if (parsedRows.length === 0 || parsedRows[0].length < 2) return null;
  if (hasHeaderSeparator && parsedRows[0]) {
    parsedRows[0] = parsedRows[0].map((c) => ({ ...c, isHeader: true }));
  }

  return { type: 'table', rows: parsedRows };
}

export function isMarkdownTableLine(line: string): boolean {
  const t = line.trim();
  if (!t.startsWith('|') || !t.endsWith('|')) return false;
  // Count pipes outside `$...$`
  let pipes = 0;
  let inMath = false;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '$' && (i === 0 || t[i - 1] !== '\\')) inMath = !inMath;
    else if (t[i] === '|' && !inMath) pipes++;
  }
  return pipes >= 3;
}

/**
 * Chuyển bảng LaTeX `\begin{tabular}{...} ... \end{tabular}` sang ContentBlock { type: 'table', rows }.
 */
export function parseLatexTabularToTableBlock(rawTabular: string): ContentBlock | null {
  const m = rawTabular.match(
    /\\begin\{tabular\}\s*(?:\[[^\]]*\])?\s*\{[^}]*\}([\s\S]*?)\\end\{tabular\}/
  );
  if (!m) return null;
  const body = m[1].trim();
  if (!body) return null;

  // Split rows by `\\` (outside nested environments)
  const rawRows = body
    .split(/\\\\(?:\s*\[[^\]]*\])?/)
    .map((r) =>
      r
        .replace(/\\hline\b/g, '')
        .replace(/\\cline\s*\{[^}]*\}/g, '')
        .replace(/\\toprule\b|\\midrule\b|\\bottomrule\b/g, '')
        .trim()
    )
    .filter(Boolean);

  const rows: TableCellData[][] = [];
  rawRows.forEach((rStr, rIdx) => {
    // Split columns by unescaped `&` outside `{...}`
    const rawCells: string[] = [];
    let cur = '';
    let braceDepth = 0;
    for (let i = 0; i < rStr.length; i++) {
      const ch = rStr[i];
      if (ch === '\\' && i + 1 < rStr.length) {
        cur += ch + rStr[i + 1];
        i++;
        continue;
      }
      if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      if (ch === '&' && braceDepth === 0) {
        rawCells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    rawCells.push(cur.trim());

    const rowCells: TableCellData[] = rawCells.map((cellRaw) => {
      const mc = cellRaw.match(/^\\multicolumn\s*\{\s*(\d+)\s*\}\s*\{[^}]*\}\s*\{([\s\S]*)\}$/);
      if (mc) {
        const span = Math.max(1, Number(mc[1]) || 1);
        return {
          blocks: parseInlineTextToBlocks(mc[2].trim()),
          ...(span > 1 ? { colspan: span } : {}),
          ...(rIdx === 0 ? { isHeader: true } : {}),
        };
      }
      return {
        blocks: parseInlineTextToBlocks(cellRaw),
        ...(rIdx === 0 ? { isHeader: true } : {}),
      };
    });

    if (rowCells.length > 0) rows.push(rowCells);
  });

  if (rows.length === 0) return null;
  return { type: 'table', rows };
}

/**
 * Chuyển đoạn văn bản nhiều dòng (gồm chữ, $...$, \begin{tikzpicture}, \begin{tabular}, bảng Markdown |...|,
 * [IMAGE: assetId], [IMAGE_URL: https://...], ![alt](https://...)) thành ContentBlock[].
 */
export function parseRichMultilineToBlocks(rawText: string): ContentBlock[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  // 1. Extract multi-line blocks first: tikzpicture, tabular, [IMAGE...], ![...](...)
  const blockTokenRe =
    /(\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}|\\begin\{tabular\}\s*(?:\[[^\]]*\])?\s*\{[^}]*\}[\s\S]*?\\end\{tabular\}|\[\s*IMAGE_URL\s*:\s*([^\]]+)\]|!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)|\[\s*IMAGE\s*:\s*([^\]]+)\])/gi;

  const out: ContentBlock[] = [];

  const pushTextAndMarkdownTables = (chunk: string) => {
    const lines = chunk.split('\n');
    let idx = 0;
    let needLineBreakBeforeNextText = false;

    while (idx < lines.length) {
      if (isMarkdownTableLine(lines[idx])) {
        const tblLines: string[] = [];
        while (idx < lines.length && isMarkdownTableLine(lines[idx])) {
          tblLines.push(lines[idx]);
          idx++;
        }
        const tblBlk = parseMarkdownPipeTable(tblLines);
        if (tblBlk) {
          out.push(tblBlk);
          needLineBreakBeforeNextText = false;
          continue;
        }
        // Fallback if not a valid table
        for (const tl of tblLines) {
          if (needLineBreakBeforeNextText && out.length > 0) out.push({ type: 'line_break' });
          out.push(...parseInlineTextToBlocks(tl));
          needLineBreakBeforeNextText = true;
        }
        continue;
      }

      const ln = lines[idx];
      idx++;
      // Check standalone Google Drive link line
      const bareDriveId = extractGoogleDriveFileId(ln.trim());
      if (bareDriveId && /^https?:\/\/\S+$/i.test(ln.trim())) {
        out.push({
          type: 'image',
          assetId: '',
          externalUrl: ln.trim(),
          alt: 'Hình vẽ đề bài',
        });
        needLineBreakBeforeNextText = false;
        continue;
      }

      if (ln.trim() === '' && out.length === 0) continue;
      if (needLineBreakBeforeNextText && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev.type !== 'image' && prev.type !== 'tikz' && prev.type !== 'table') {
          out.push({ type: 'line_break' });
        }
      }
      if (ln.length > 0) {
        out.push(...parseInlineTextToBlocks(ln));
      }
      needLineBreakBeforeNextText = true;
    }
  };

  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = blockTokenRe.exec(normalized)) !== null) {
    if (m.index > lastIdx) {
      pushTextAndMarkdownTables(normalized.slice(lastIdx, m.index));
    }
    const full = m[0];
    if (/^\\begin\{tikzpicture\}/i.test(full)) {
      out.push({ type: 'tikz', code: full.trim() });
    } else if (/^\\begin\{tabular\}/i.test(full)) {
      const tbl = parseLatexTabularToTableBlock(full);
      if (tbl) out.push(tbl);
      else out.push({ type: 'text', text: full });
    } else if (m[2]) {
      // [IMAGE_URL: ...]
      out.push({
        type: 'image',
        assetId: '',
        externalUrl: m[2].trim(),
        alt: 'Hình vẽ minh họa',
      });
    } else if (m[4]) {
      // ![alt](https://...)
      out.push({
        type: 'image',
        assetId: '',
        externalUrl: m[4].trim(),
        alt: (m[3] || 'Hình vẽ minh họa').trim(),
      });
    } else if (m[5]) {
      // [IMAGE: assetId]
      const rawRef = m[5].trim();
      if (/^https?:\/\//i.test(rawRef)) {
        out.push({ type: 'image', assetId: '', externalUrl: rawRef, alt: 'Hình vẽ minh họa' });
      } else {
        out.push({ type: 'image', assetId: rawRef, alt: 'Hình vẽ minh họa' });
      }
    }
    lastIdx = m.index + full.length;
  }

  if (lastIdx < normalized.length) {
    pushTextAndMarkdownTables(normalized.slice(lastIdx));
  }

  // Trim trailing line_breaks
  while (out.length > 0 && out[out.length - 1].type === 'line_break') {
    out.pop();
  }
  return out;
}

/**
 * Chuyển ContentBlock[] sang chuỗi văn bản LaTeX + Markdown dễ đọc để giáo viên sửa nguyên câu.
 */
export function serializeBlocksToRawText(blocks: ContentBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'line_break') {
      parts.push('\n');
    } else if (b.type === 'text') {
      if (b.bold) parts.push(`**${b.text}**`);
      else if (b.italic) parts.push(`*${b.text}*`);
      else parts.push(b.text);
    } else if (b.type === 'formula') {
      if (b.latex) {
        parts.push(b.displayMode ? `$$${b.latex}$$` : `$${b.latex}$`);
      } else if (b.assetId) {
        parts.push(`[IMAGE: ${b.assetId}]`);
      }
    } else if (b.type === 'tikz') {
      parts.push(`\n${b.code.trim()}\n`);
    } else if (b.type === 'image') {
      if (b.externalUrl) {
        parts.push(`\n[IMAGE_URL: ${b.externalUrl}]\n`);
      } else if (b.assetId) {
        parts.push(`\n[IMAGE: ${b.assetId}]\n`);
      }
    } else if (b.type === 'table') {
      const mdLines: string[] = [];
      const colCount = Math.max(2, ...b.rows.map((r) => r.length));
      b.rows.forEach((row, rIdx) => {
        const cells = row.map((c) =>
          serializeBlocksToRawText(c.blocks).replace(/\s*\n\s*/g, ' ').trim()
        );
        while (cells.length < colCount) cells.push('');
        mdLines.push(`| ${cells.join(' | ')} |`);
        if (rIdx === 0) {
          mdLines.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
        }
      });
      parts.push(`\n${mdLines.join('\n')}\n`);
    }
  }
  return parts
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface RawSerializableQuestion {
  questionType: string;
  stemBlocks: ContentBlock[];
  choices: ChoiceItem[];
  statements: SubStatementItem[];
  answerKey: {
    correctChoice?: string | null;
    trueFalseKeys?: Record<string, boolean> | null;
    acceptedShortAnswers?: string[] | null;
    rubricBlocks: ContentBlock[];
  };
}

/**
 * Xuất toàn bộ nội dung 1 câu hỏi (Đề bài + Bảng + Hình + Phương án + Đáp án + Lời giải)
 * thành 1 văn bản thống nhất để giáo viên sửa nhanh toàn bộ câu.
 */
export function serializeFullQuestionToRawText(q: RawSerializableQuestion): string {
  const lines: string[] = [];
  lines.push(serializeBlocksToRawText(q.stemBlocks));

  if (q.questionType === 'multiple_choice') {
    if (q.choices.length > 0) {
      lines.push('');
      for (const ch of q.choices) {
        lines.push(`${ch.label}. ${serializeBlocksToRawText(ch.blocks)}`);
      }
    }
    lines.push('');
    lines.push(`Đáp án: ${q.answerKey.correctChoice || 'A'}`);
  } else if (q.questionType === 'true_false') {
    if (q.statements.length > 0) {
      lines.push('');
      for (const st of q.statements) {
        const kv = q.answerKey.trueFalseKeys?.[st.label];
        const tag = kv === true ? '[Đúng] ' : kv === false ? '[Sai] ' : '';
        lines.push(`${st.label}) ${tag}${serializeBlocksToRawText(st.blocks)}`);
      }
    }
  } else if (q.questionType === 'short_answer') {
    lines.push('');
    lines.push(`Đáp số: ${(q.answerKey.acceptedShortAnswers || []).join(' ; ')}`);
  }

  if (q.answerKey.rubricBlocks && q.answerKey.rubricBlocks.length > 0) {
    lines.push('');
    lines.push('Lời giải:');
    lines.push(serializeBlocksToRawText(q.answerKey.rubricBlocks));
  }

  return lines.join('\n').trim();
}

/**
 * Đọc ngược văn bản nguyên câu của giáo viên thành cấu trúc câu hỏi chuẩn (stemBlocks, choices/statements, answerKey, rubricBlocks).
 */
export function parseRawTextIntoFullQuestion<T extends RawSerializableQuestion>(
  rawText: string,
  baseQuestion: T
): T {
  const updated: T = JSON.parse(JSON.stringify(baseQuestion));
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

  // Split off `Lời giải:` / `Hướng dẫn giải:` section at bottom if present
  let mainPart = text;
  let solutionPart = '';
  const solMatch = text.match(/\n\s*(?:Lời\s*giải|Hướng\s*dẫn\s*(?:giải|chấm))(?:\s*chi\s*tiết)?\s*[:.]?\s*\n([\s\S]*)$/i);
  if (solMatch && solMatch.index !== undefined) {
    mainPart = text.slice(0, solMatch.index).trim();
    solutionPart = solMatch[1].trim();
  }

  // Strip optional leading "Câu X." if teacher pasted directly from Word
  mainPart = mainPart.replace(/^(?:Câu|Bài)\s*\d+\s*(?:\([^)]*điểm[^)]*\)\s*)?[.:]\s*/i, '');

  if (updated.questionType === 'multiple_choice') {
    // Check explicit `Đáp án: B` or `Chọn B` line in mainPart or solutionPart
    let detectedAns = updated.answerKey.correctChoice || null;
    const ansLineRe = /(?:^|\n)\s*(?:Đáp\s*án(?:\s*đúng)?|Chọn)\s*[:\-]?\s*([A-D])\b[^\n]*/i;
    const mMainAns = mainPart.match(ansLineRe);
    if (mMainAns) {
      detectedAns = mMainAns[1].toUpperCase();
      mainPart = (
        mainPart.slice(0, mMainAns.index!) +
        mainPart.slice(mMainAns.index! + mMainAns[0].length)
      ).trim();
    } else {
      const mSolAns = solutionPart.match(/(?:^|\n)\s*(?:Đáp\s*án|Chọn)\s*[:\-]?\s*([A-D])\b/i);
      if (mSolAns) detectedAns = mSolAns[1].toUpperCase();
    }

    // Split stem vs options A. / B. / C. / D. (supports either 1 option per line or multiple options separated by tabs/2+ spaces)
    const optionMarkerRe = /(?:^|\n|\t|\s{2,})(\*?[A-D]\*?)\s*\.\s*/g;
    const markers: Array<{ label: string; isStarred: boolean; start: number; contentStart: number }> = [];
    let om: RegExpExecArray | null;
    while ((om = optionMarkerRe.exec(mainPart)) !== null) {
      const rawLbl = om[1];
      const cleanLbl = rawLbl.replace(/\*/g, '').toUpperCase();
      const leadLen = om[0].indexOf(rawLbl);
      const markerPos = om.index + leadLen;
      markers.push({
        label: cleanLbl,
        isStarred: rawLbl.includes('*'),
        start: markerPos,
        contentStart: om.index + om[0].length,
      });
    }

    if (markers.length >= 2 && markers[0].label === 'A') {
      const stemRaw = mainPart.slice(0, markers[0].start).trim();
      updated.stemBlocks = parseRichMultilineToBlocks(stemRaw);
      const newChoices: ChoiceItem[] = [];
      for (let i = 0; i < markers.length; i++) {
        const endPos = i + 1 < markers.length ? markers[i + 1].start : mainPart.length;
        const optContent = mainPart.slice(markers[i].contentStart, endPos).trim();
        if (markers[i].isStarred) detectedAns = markers[i].label;
        newChoices.push({
          label: markers[i].label,
          blocks: parseRichMultilineToBlocks(optContent),
        });
      }
      updated.choices = newChoices;
    } else {
      updated.stemBlocks = parseRichMultilineToBlocks(mainPart);
    }
    updated.answerKey.correctChoice = detectedAns;
  } else if (updated.questionType === 'true_false') {
    // Match lines starting with a) / b) / c) / d)
    const stmtRe = /(?:^|\n)\s*([a-d])\s*[).]\s*/gi;
    const stMarkers: Array<{ label: string; start: number; contentStart: number }> = [];
    let sm: RegExpExecArray | null;
    while ((sm = stmtRe.exec(mainPart)) !== null) {
      const leadOffset = sm[0].search(/[a-d]/i);
      stMarkers.push({
        label: sm[1].toLowerCase(),
        start: sm.index + leadOffset,
        contentStart: sm.index + sm[0].length,
      });
    }

    if (stMarkers.length >= 2 && stMarkers[0].label === 'a') {
      const stemRaw = mainPart.slice(0, stMarkers[0].start).trim();
      updated.stemBlocks = parseRichMultilineToBlocks(stemRaw);
      const nextStatements: SubStatementItem[] = [];
      const nextKeys: Record<string, boolean> = { ...(updated.answerKey.trueFalseKeys || {}) };

      for (let i = 0; i < stMarkers.length; i++) {
        const endPos = i + 1 < stMarkers.length ? stMarkers[i + 1].start : mainPart.length;
        let stRaw = mainPart.slice(stMarkers[i].contentStart, endPos).trim();
        // Check leading `[Đúng]` / `[Sai]` / `[Đ]` / `[S]` or trailing `(Đúng)` / `(Sai)`
        const leadKey = stRaw.match(/^\[\s*(Đúng|Sai|Đ|S)\s*\]\s*/i);
        if (leadKey) {
          nextKeys[stMarkers[i].label] = /^Đ/i.test(leadKey[1]);
          stRaw = stRaw.slice(leadKey[0].length).trim();
        } else {
          const trailKey = stRaw.match(/\s*\[\s*(Đúng|Sai|Đ|S)\s*\]\s*$/i);
          if (trailKey && trailKey.index !== undefined) {
            nextKeys[stMarkers[i].label] = /^Đ/i.test(trailKey[1]);
            stRaw = stRaw.slice(0, trailKey.index).trim();
          }
        }
        nextStatements.push({
          label: stMarkers[i].label,
          blocks: parseRichMultilineToBlocks(stRaw),
        });
      }
      updated.statements = nextStatements;
      updated.answerKey.trueFalseKeys = nextKeys;
    } else {
      updated.stemBlocks = parseRichMultilineToBlocks(mainPart);
    }
  } else if (updated.questionType === 'short_answer') {
    const saLineRe = /(?:^|\n)\s*(?:Đáp\s*(?:số|án)|Kết\s*quả)\s*[:\-]\s*([^\n]+)/i;
    const mSa = mainPart.match(saLineRe);
    if (mSa && mSa.index !== undefined) {
      const rawAns = mSa[1]
        .replace(/\$/g, '')
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (rawAns.length > 0) updated.answerKey.acceptedShortAnswers = rawAns;
      mainPart = (
        mainPart.slice(0, mSa.index) + mainPart.slice(mSa.index + mSa[0].length)
      ).trim();
    }
    updated.stemBlocks = parseRichMultilineToBlocks(mainPart);
  } else {
    updated.stemBlocks = parseRichMultilineToBlocks(mainPart);
  }

  if (solutionPart) {
    updated.answerKey.rubricBlocks = parseRichMultilineToBlocks(solutionPart);
  } else if (solMatch) {
    updated.answerKey.rubricBlocks = [];
  }

  return updated;
}
