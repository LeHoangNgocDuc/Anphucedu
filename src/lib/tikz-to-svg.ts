/**
 * Bộ biên dịch Hình học LaTeX TikZ / tkz-euclide sang Vector SVG sắc nét ngay trên Web & Serverless.
 * Hỗ trợ:
 * - \begin{tikzpicture}[scale=...] ... \end{tikzpicture}
 * - \coordinate (A) at (x,y); / (angle:r); / ($(A)!t!(B)$); / ($(A)!(P)!(B)$);
 * - \tkzDefPoint(x,y){A}, \tkzDefMidPoint(A,B)\tkzGetPoint{M}
 * - \draw, \fill, \filldraw với nét liền, nét đứt (dashed), nét chấm (dotted), màu sắc, mũi tên (->, <->, |-|),
 *   đoạn thẳng, đa giác (-- cycle), đường tròn (circle), elip/sơ đồ Venn (ellipse), hình chữ nhật (rectangle), cung tròn (arc).
 * - \node[above, below, left, right, above left, ...] at (x,y) {$A$}; & nhãn dọc theo đoạn thẳng.
 * - Ký hiệu hình học chuyên dụng: \tkzMarkRightAngle(B,H,A), \tkzMarkAngle(C,B,A),
 *   \tkzMarkSegment[mark=|](A,B), \tkzMarkSegments[mark=||](B,H H,C), \tkzDrawPoints(A,B,C), \tkzDrawSegments(A,B ...).
 */

export interface TikzCompileResult {
  svg: string;
  width: number;
  height: number;
  elementCount: number;
  warnings: string[];
}

interface Pt {
  x: number;
  y: number;
}

const COLOR_MAP: Record<string, string> = {
  black: '#0f172a',
  white: '#ffffff',
  blue: '#0b5394',
  navy: '#1e3a8a',
  royalblue: '#1d4ed8',
  cyan: '#0284c7',
  teal: '#0d9488',
  green: '#15803d',
  forestgreen: '#15803d',
  darkgreen: '#166534',
  red: '#b91c1c',
  brickred: '#b42318',
  darkred: '#991b1b',
  orange: '#c2410c',
  brown: '#78350f',
  purple: '#7e22ce',
  violet: '#6d28d9',
  gray: '#64748b',
  grey: '#64748b',
  darkgray: '#334155',
  lightgray: '#cbd5e1',
  yellow: '#eab308',
};

function resolveTikzColor(raw: string | undefined, fallback = '#0f172a'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith('#')) return trimmed;
  const lower = trimmed.toLowerCase();
  if (COLOR_MAP[lower]) return COLOR_MAP[lower];
  // Handle TikZ color mixes like "blue!70!black" or "teal!15"
  if (lower.includes('!')) {
    const parts = lower.split('!');
    const base = COLOR_MAP[parts[0]] || fallback;
    const pct = Number(parts[1]);
    if (!parts[2] && Number.isFinite(pct) && pct <= 30) {
      // Very light tint fill (e.g. blue!10, orange!15)
      if (parts[0].includes('blue') || parts[0].includes('cyan')) return '#eff6ff';
      if (parts[0].includes('teal') || parts[0].includes('green')) return '#f0fdf4';
      if (parts[0].includes('red') || parts[0].includes('brick')) return '#fef2f2';
      if (parts[0].includes('orange') || parts[0].includes('yellow') || parts[0].includes('brown'))
        return '#fffbeb';
      return '#f8fafc';
    }
    return base;
  }
  return fallback;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface ParsedStyle {
  stroke: string;
  hasStroke: boolean;
  fill: string;
  hasFill: boolean;
  fillOpacity?: number;
  opacity?: number;
  strokeWidth: number;
  dashArray?: string;
  arrowStart?: 'arrow' | 'bar';
  arrowEnd?: 'arrow' | 'bar';
  roundedRadius?: number;
  domain?: [number, number];
  samples?: number;
  anchorDx: number;
  anchorDy: number;
  textAnchor: 'start' | 'middle' | 'end';
  dominantBaseline: 'auto' | 'middle' | 'hanging';
  textColor?: string;
  fontSizeScale: number;
  mark?: string;
  size?: number;
}

function parseStyleOptions(optStr: string | undefined, cmd: string): ParsedStyle {
  const isFillOnly = cmd === '\\fill';
  const isFillDraw = cmd === '\\filldraw';
  const st: ParsedStyle = {
    stroke: '#0f172a',
    hasStroke: !isFillOnly,
    fill: isFillOnly || isFillDraw ? '#0f172a' : 'none',
    hasFill: isFillOnly || isFillDraw,
    strokeWidth: 2.1,
    anchorDx: 0,
    anchorDy: 0,
    textAnchor: 'middle',
    dominantBaseline: 'middle',
    fontSizeScale: 1,
  };

  if (!optStr) return st;

  const tokens = optStr
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  let ExplicitColor: string | undefined;

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    const eqIdx = tok.indexOf('=');
    const key = eqIdx >= 0 ? tok.slice(0, eqIdx).trim().toLowerCase() : lower;
    const val = eqIdx >= 0 ? tok.slice(eqIdx + 1).trim() : '';

    if (key === 'ultra thin') st.strokeWidth = 0.9;
    else if (key === 'very thin') st.strokeWidth = 1.2;
    else if (key === 'thin') st.strokeWidth = 1.5;
    else if (key === 'semithick') st.strokeWidth = 1.9;
    else if (key === 'thick') st.strokeWidth = 2.3;
    else if (key === 'very thick') st.strokeWidth = 3.1;
    else if (key === 'ultra thick') st.strokeWidth = 4.0;
    else if (key === 'line width') {
      const n = parseFloat(val);
      if (Number.isFinite(n)) st.strokeWidth = Math.max(0.8, n * 1.9);
    } else if (key === 'dashed' || key === 'densely dashed') {
      st.dashArray = '7,5';
    } else if (key === 'loosely dashed') {
      st.dashArray = '10,8';
    } else if (key === 'dotted' || key === 'densely dotted') {
      st.dashArray = '2.5,4';
    } else if (key === 'solid') {
      st.dashArray = undefined;
    } else if (key === '->' || key === '-stealth' || key === '-latex' || key === '>=stealth') {
      if (key !== '>=stealth') st.arrowEnd = 'arrow';
    } else if (key === '<-' || key === 'stealth-' || key === 'latex-') {
      st.arrowStart = 'arrow';
    } else if (key === '<->' || key === 'stealth-stealth' || key === 'latex-latex') {
      st.arrowStart = 'arrow';
      st.arrowEnd = 'arrow';
    } else if (key === '|-|') {
      st.arrowStart = 'bar';
      st.arrowEnd = 'bar';
    } else if (key === '|->') {
      st.arrowStart = 'bar';
      st.arrowEnd = 'arrow';
    } else if (key === 'rounded corners') {
      st.roundedRadius = val ? Math.max(3, parseFloat(val) * 1.5 || 6) : 7;
    } else if (key === 'draw') {
      st.hasStroke = val !== 'none';
      if (val && val !== 'none') st.stroke = resolveTikzColor(val, st.stroke);
    } else if (key === 'fill') {
      st.hasFill = val !== 'none';
      st.fill = val ? resolveTikzColor(val, '#f8fafc') : '#0f172a';
    } else if (key === 'fill opacity') {
      const n = parseFloat(val);
      if (Number.isFinite(n)) st.fillOpacity = Math.min(1, Math.max(0, n));
    } else if (key === 'opacity') {
      const n = parseFloat(val);
      if (Number.isFinite(n)) st.opacity = Math.min(1, Math.max(0, n));
    } else if (key === 'domain') {
      const dm = val.split(':').map((s) => parseFloat(s.trim()));
      if (dm.length === 2 && Number.isFinite(dm[0]) && Number.isFinite(dm[1])) {
        st.domain = [dm[0], dm[1]];
      }
    } else if (key === 'samples') {
      const n = parseInt(val, 10);
      if (Number.isFinite(n) && n >= 4) st.samples = Math.min(200, n);
    } else if (key === 'color' || key === 'text') {
      const c = resolveTikzColor(val, '#0f172a');
      st.textColor = c;
      if (key === 'color') {
        st.stroke = c;
        if (isFillOnly) st.fill = c;
      }
    } else if (key === 'mark') {
      st.mark = val;
    } else if (key === 'size') {
      const s = parseFloat(val);
      if (Number.isFinite(s)) st.size = s;
    } else if (key === 'above') {
      st.anchorDy = -(val ? parseFloat(val) * 2 || 11 : 11);
      st.dominantBaseline = 'auto';
    } else if (key === 'below') {
      st.anchorDy = val ? parseFloat(val) * 2 || 14 : 14;
      st.dominantBaseline = 'hanging';
    } else if (key === 'left') {
      st.anchorDx = -(val ? parseFloat(val) * 2 || 10 : 10);
      st.textAnchor = 'end';
    } else if (key === 'right') {
      st.anchorDx = val ? parseFloat(val) * 2 || 10 : 10;
      st.textAnchor = 'start';
    } else if (key === 'above left') {
      st.anchorDx = -8;
      st.anchorDy = -8;
      st.textAnchor = 'end';
      st.dominantBaseline = 'auto';
    } else if (key === 'above right') {
      st.anchorDx = 8;
      st.anchorDy = -8;
      st.textAnchor = 'start';
      st.dominantBaseline = 'auto';
    } else if (key === 'below left') {
      st.anchorDx = -8;
      st.anchorDy = 11;
      st.textAnchor = 'end';
      st.dominantBaseline = 'hanging';
    } else if (key === 'below right') {
      st.anchorDx = 8;
      st.anchorDy = 11;
      st.textAnchor = 'start';
      st.dominantBaseline = 'hanging';
    } else if (key === 'font') {
      if (val.includes('small') || val.includes('footnotesize')) st.fontSizeScale = 0.88;
      if (val.includes('large') || val.includes('Large')) st.fontSizeScale = 1.15;
    } else if (!eqIdx || eqIdx < 0) {
      const maybeColor = COLOR_MAP[lower] || (lower.includes('!') ? resolveTikzColor(lower, '') : '');
      if (maybeColor) {
        ExplicitColor = maybeColor;
      }
    }
  }

  if (ExplicitColor) {
    st.stroke = ExplicitColor;
    st.textColor = st.textColor || ExplicitColor;
    if (isFillOnly || isFillDraw) {
      st.fill = ExplicitColor;
    }
  }

  return st;
}

/**
 * Bộ tính biểu thức Toán an toàn (không dùng eval) cho lệnh TikZ `plot (\x, {expr})`
 * Hỗ trợ: +, -, *, /, ^, ngoặc (), biến \x / x, hằng số pi, e, hàm sin, cos, tan, sqrt, abs, ln, exp.
 */
function evalTikzMathExpr(rawExpr: string, xVal: number): number {
  const s = rawExpr
    .replace(/\\x\b/g, '(x)')
    .replace(/deg\s*\(/g, '(')
    .replace(/\s+/g, '');
  let pos = 0;

  const peek = () => s[pos] || '';

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = s[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseUnary();
    while (peek() === '*' || peek() === '/') {
      const op = s[pos++];
      const right = parseUnary();
      left = op === '*' ? left * right : right === 0 ? NaN : left / right;
    }
    return left;
  };

  const parseUnary = (): number => {
    if (peek() === '+') {
      pos++;
      return parseUnary();
    }
    if (peek() === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePower();
  };

  const parsePower = (): number => {
    let base = parsePrimary();
    if (peek() === '^') {
      pos++;
      const exp = parseUnary();
      base = Math.pow(base, exp);
    }
    return base;
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      pos++;
      const v = parseExpr();
      if (peek() === ')') pos++;
      return v;
    }
    const numMatch = s.slice(pos).match(/^(?:\d+(?:\.\d+)?|\.\d+)/);
    if (numMatch) {
      pos += numMatch[0].length;
      return parseFloat(numMatch[0]);
    }
    const idMatch = s.slice(pos).match(/^[a-zA-Z]+/);
    if (idMatch) {
      const name = idMatch[0].toLowerCase();
      pos += idMatch[0].length;
      if (name === 'x') return xVal;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (peek() === '(') {
        pos++;
        const arg = parseExpr();
        if (peek() === ')') pos++;
        if (name === 'sin') return Math.sin(arg);
        if (name === 'cos') return Math.cos(arg);
        if (name === 'tan') return Math.tan(arg);
        if (name === 'sqrt') return arg < 0 ? NaN : Math.sqrt(arg);
        if (name === 'abs') return Math.abs(arg);
        if (name === 'ln' || name === 'log') return arg <= 0 ? NaN : Math.log(arg);
        if (name === 'exp') return Math.exp(arg);
      }
    }
    return NaN;
  };

  try {
    return parseExpr();
  } catch {
    return NaN;
  }
}

/**
 * Chuyển chuỗi nhãn Toán LaTeX trong \node {...} sang SVG <tspan> sắc nét
 * (giữ nguyên độ °, ký hiệu góc, tam giác, chỉ số dưới A_1, số mũ, chữ nghiêng Toán học).
 */
function renderNodeLabelToSvgInner(rawLabel: string): {
  svgInner: string;
  approxCharLen: number;
  isPureSingleVar: boolean;
} {
  let txt = rawLabel.trim();
  const hadMathDollar = txt.includes('$');

  // Replace common LaTeX commands inside labels
  txt = txt
    .replace(/\\textbf\{([^{}]*)\}/g, '$1')
    .replace(/\\textit\{([^{}]*)\}/g, '$1')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^{}]*)\}/g, '$1')
    .replace(/\\widehat\{([^{}]*)\}/g, '∠$1')
    .replace(/\^\{\\circ\}|\^\\circ/g, '°')
    .replace(/\\triangle\b/g, '△')
    .replace(/\\parallel\b/g, '∥')
    .replace(/\\perp\b/g, '⊥')
    .replace(/\\times\b/g, '×')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\pm\b/g, '±')
    .replace(/\\le\b|\\leq\b/g, '≤')
    .replace(/\\ge\b|\\geq\b/g, '≥')
    .replace(/\\neq\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\in\b/g, '∈')
    .replace(/\\notin\b/g, '∉')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\alpha\b/g, 'α')
    .replace(/\\beta\b/g, 'β')
    .replace(/\\gamma\b/g, 'γ')
    .replace(/\\,/g, ' ')
    .replace(/\$/g, '')
    .trim();

  const isPureSingleVar =
    hadMathDollar && /^[A-Za-z]'?$/.test(txt);

  // Handle subscripts & superscripts (e.g. A_1, A_{1}, cm^2, x^{2})
  const tokenRe = /(_\{([^{}]+)\}|_([A-Za-z0-9])|\^\{([^{}]+)\}|\^([A-Za-z0-9]))/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  const tspans: string[] = [];
  let plainCounter = 0;

  while ((m = tokenRe.exec(txt)) !== null) {
    if (m.index > lastIdx) {
      const seg = txt.slice(lastIdx, m.index);
      plainCounter += seg.length;
      tspans.push(escapeXml(seg));
    }
    const subVal = m[2] || m[3];
    const supVal = m[4] || m[5];
    if (subVal) {
      plainCounter += subVal.length * 0.7;
      tspans.push(
        `<tspan baseline-shift="sub" font-size="76%" font-style="normal">${escapeXml(subVal)}</tspan>`
      );
    } else if (supVal) {
      plainCounter += supVal.length * 0.7;
      tspans.push(
        `<tspan baseline-shift="super" font-size="76%" font-style="normal">${escapeXml(supVal)}</tspan>`
      );
    }
    lastIdx = m.index + m[0].length;
  }

  if (lastIdx < txt.length) {
    const tail = txt.slice(lastIdx);
    plainCounter += tail.length;
    tspans.push(escapeXml(tail));
  }

  const isItalicMath =
    isPureSingleVar || (hadMathDollar && /^[A-Za-z]'?(?:_[A-Za-z0-9{}]+)?$/.test(rawLabel.replace(/\$/g, '').trim()));

  const inner = isItalicMath
    ? `<tspan font-family="'Times New Roman', Georgia, serif" font-style="italic">${tspans.join('')}</tspan>`
    : tspans.join('');

  return {
    svgInner: inner,
    approxCharLen: Math.max(1, plainCounter),
    isPureSingleVar,
  };
}

export function extractTikzBlocksFromText(text: string): Array<
  | { kind: 'text'; content: string }
  | { kind: 'tikz'; code: string }
> {
  if (!text.includes('\\begin{tikzpicture}')) {
    return [{ kind: 'text', content: text }];
  }
  const re = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;
  const out: Array<{ kind: 'text'; content: string } | { kind: 'tikz'; code: string }> = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      out.push({ kind: 'text', content: text.slice(last, m.index) });
    }
    out.push({ kind: 'tikz', code: m[0].trim() });
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    out.push({ kind: 'text', content: text.slice(last) });
  }
  return out;
}

/** Tìm vị trí ngoặc nhọn đóng tương ứng với ngoặc mở tại vị trí `open`. */
function findMatchingBrace(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function expandForeachList(listRaw: string): string[] | null {
  const items = listRaw
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
  const dotsIdx = items.findIndex((x) => x === '...' || x === '\\ldots' || x === '\\dots');
  if (dotsIdx < 0) return items;
  if (dotsIdx === 0 || dotsIdx === items.length - 1) return null;
  const first = parseFloat(items[0]);
  const prev = parseFloat(items[dotsIdx - 1]);
  const last = parseFloat(items[items.length - 1]);
  if (![first, prev, last].every(Number.isFinite)) return null;
  let step = dotsIdx >= 2 ? prev - parseFloat(items[dotsIdx - 2]) : last >= first ? 1 : -1;
  if (!Number.isFinite(step) || step === 0) step = 1;
  const out: string[] = [];
  const head = items.slice(0, dotsIdx);
  out.push(...head);
  let v = prev + step;
  let guard = 0;
  while ((step > 0 ? v <= last + 1e-9 : v >= last - 1e-9) && guard++ < 400) {
    out.push(String(Number(v.toFixed(6))));
    v += step;
  }
  return out;
}

/** Khai triển `\foreach \x in {a,b,...,c} { ... }` thành các lệnh vẽ lặp lại. */
function expandTikzForeach(src: string): string {
  let text = src;
  for (let round = 0; round < 6; round++) {
    const idx = text.indexOf('\\foreach');
    if (idx < 0) break;
    const head = text.slice(idx).match(/^\\foreach\s*\\([A-Za-z]+)\s*in\s*/);
    if (!head) break;
    const varName = head[1];
    const listOpen = idx + head[0].length;
    if (text[listOpen] !== '{') break;
    const listClose = findMatchingBrace(text, listOpen);
    if (listClose < 0) break;
    const values = expandForeachList(text.slice(listOpen + 1, listClose));
    let bodyStart = listClose + 1;
    while (/\s/.test(text[bodyStart] || '')) bodyStart++;
    let body: string;
    let bodyEnd: number;
    if (text[bodyStart] === '{') {
      const close = findMatchingBrace(text, bodyStart);
      if (close < 0) break;
      body = text.slice(bodyStart + 1, close);
      bodyEnd = close + 1;
    } else {
      const semi = text.indexOf(';', bodyStart);
      if (semi < 0) break;
      body = text.slice(bodyStart, semi + 1);
      bodyEnd = semi + 1;
    }
    const re = new RegExp(`\\\\${varName}(?![A-Za-z])`, 'g');
    const expanded = (values || [])
      .map((v) => {
        const b = body.replace(re, v);
        return b.trim().endsWith(';') ? b : `${b.trim()};`;
      })
      .join('\n');
    text = `${text.slice(0, idx)}${expanded}${text.slice(bodyEnd)}`;
  }
  return text;
}

export function compileTikzToSvg(rawCode: string): TikzCompileResult | null {
  if (!rawCode || !rawCode.includes('tikzpicture')) return null;

  const warnings: string[] = [];
  // Strip % comments (except \% escaped percent!)
  const cleanedLines = rawCode
    .split(/\r?\n/)
    .map((line) => line.replace(/(?<!\\)%.*$/, '').trim())
    .filter(Boolean);

  const fullBodyMatch = cleanedLines
    .join('\n')
    .match(/\\begin\{tikzpicture\}(?:\s*\[([^\]]*)\])?([\s\S]*?)\\end\{tikzpicture\}/);
  if (!fullBodyMatch) return null;

  const envOpts = fullBodyMatch[1] || '';
  const bodyStr = fullBodyMatch[2] || '';

  let unitPx = 56; // 1 TikZ cm = 56 SVG px
  const scaleMatch = envOpts.match(/(?<![xy]\s*)scale\s*=\s*([-\d.]+)/i);
  if (scaleMatch) {
    const s = parseFloat(scaleMatch[1]);
    if (Number.isFinite(s) && s > 0.1 && s <= 8) {
      unitPx = 56 * s;
    }
  }
  // Tùy chọn x=0.83cm, y=0.8cm: tỉ lệ riêng cho từng trục (mặc định 1cm)
  const parseAxisUnit = (axis: 'x' | 'y'): number => {
    const m = envOpts.match(new RegExp(`(?:^|[,\\s])${axis}\\s*=\\s*([-\\d.]+)\\s*(cm|mm|pt)?`, 'i'));
    if (!m) return 1;
    const v = parseFloat(m[1]);
    if (!Number.isFinite(v) || v <= 0) return 1;
    const unit = (m[2] || 'cm').toLowerCase();
    return unit === 'mm' ? v / 10 : unit === 'pt' ? v / 28.45 : v;
  };
  const axisScaleX = parseAxisUnit('x');
  const axisScaleY = parseAxisUnit('y');

  const coords = new Map<string, Pt>(); // stored in TikZ math coordinates (y up)
  const toSvg = (p: Pt): Pt => ({
    x: Number((p.x * axisScaleX * unitPx).toFixed(2)),
    y: Number((-p.y * axisScaleY * unitPx).toFixed(2)),
  });

  // Track bounding box in SVG pixel space
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expandBox = (sx: number, sy: number, padX = 6, padY = 6) => {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
    minX = Math.min(minX, sx - padX);
    minY = Math.min(minY, sy - padY);
    maxX = Math.max(maxX, sx + padX);
    maxY = Math.max(maxY, sy + padY);
  };

  const resolveCoordExpr = (rawExpr: string, currentPt?: Pt): Pt | null => {
    const expr = rawExpr.trim().replace(/^\(|\)$/g, '').trim();
    if (!expr) return null;

    // 1. Named coordinate: (A)
    if (coords.has(expr)) {
      return { ...coords.get(expr)! };
    }

    // 2. Barycentric / Midpoint / Projection syntax: $(A)!0.5!(B)$ or $(A)!(P)!(B)$
    if (expr.startsWith('$') && expr.endsWith('$')) {
      const inner = expr.slice(1, -1).trim();
      const projMatch = inner.match(/^\(([^)]+)\)\s*!\s*\(([^)]+)\)\s*!\s*\(([^)]+)\)$/);
      if (projMatch) {
        const A = coords.get(projMatch[1].trim());
        const P = coords.get(projMatch[2].trim());
        const B = coords.get(projMatch[3].trim());
        if (A && P && B) {
          const dx = B.x - A.x;
          const dy = B.y - A.y;
          const len2 = dx * dx + dy * dy;
          if (len2 > 1e-9) {
            const t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2;
            return { x: A.x + t * dx, y: A.y + t * dy };
          }
        }
      }
      const interpMatch = inner.match(/^\(([^)]+)\)\s*!\s*([-\d.]+)\s*!\s*\(([^)]+)\)$/);
      if (interpMatch) {
        const A = coords.get(interpMatch[1].trim());
        const t = parseFloat(interpMatch[2]);
        const B = coords.get(interpMatch[3].trim());
        if (A && B && Number.isFinite(t)) {
          return { x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) };
        }
      }
    }

    // 3. Polar coordinate: (angle:radius)
    const polarMatch = expr.match(/^([-\d.]+)\s*:\s*([-\d.]+)(?:cm|pt)?$/);
    if (polarMatch) {
      const deg = parseFloat(polarMatch[1]);
      let r = parseFloat(polarMatch[2]);
      if (expr.endsWith('pt')) r = r / 28.45;
      if (Number.isFinite(deg) && Number.isFinite(r)) {
        const rad = (deg * Math.PI) / 180;
        const base = currentPt || { x: 0, y: 0 };
        return {
          x: base.x + r * Math.cos(rad),
          y: base.y + r * Math.sin(rad),
        };
      }
    }

    // 4. Cartesian (x, y)
    const cartMatch = expr.match(/^([-\d.]+)(?:cm|pt)?\s*,\s*([-\d.]+)(?:cm|pt)?$/);
    if (cartMatch) {
      const x = parseFloat(cartMatch[1]);
      const y = parseFloat(cartMatch[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        return { x, y };
      }
    }

    return null;
  };

  const parseDimToMathUnits = (rawDim: string): number => {
    const s = rawDim.trim();
    const val = parseFloat(s);
    if (!Number.isFinite(val)) return 0.1;
    if (s.endsWith('pt')) return val / 28.45;
    if (s.endsWith('mm')) return val / 10;
    return val;
  };

  const svgShapes: string[] = [];
  const svgOverlayNodes: string[] = [];

  const emitNodeLabel = (pt: Pt, optStr: string | undefined, content: string) => {
    const st = parseStyleOptions(optStr, '\\node');
    const sp = toSvg(pt);
    const { svgInner, approxCharLen } = renderNodeLabelToSvgInner(content);
    if (!svgInner) return;

    const fontSize = Math.round(17 * st.fontSizeScale);
    const tx = Number((sp.x + st.anchorDx).toFixed(2));
    const ty = Number((sp.y + st.anchorDy).toFixed(2));
    const estW = Math.max(18, approxCharLen * fontSize * 0.58 + 10);
    const estH = fontSize + 10;

    if (st.hasFill || st.hasStroke) {
      let rx = tx - estW / 2;
      if (st.textAnchor === 'start') rx = tx - 5;
      else if (st.textAnchor === 'end') rx = tx - estW + 5;
      let ry = ty - estH / 2;
      if (st.dominantBaseline === 'auto') ry = ty - estH + 4;
      else if (st.dominantBaseline === 'hanging') ry = ty - 4;

      const rad = st.roundedRadius ?? 4;
      svgOverlayNodes.push(
        `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${estW.toFixed(1)}" height="${estH.toFixed(1)}" rx="${rad}" fill="${st.hasFill ? st.fill : 'white'}" ${
          st.hasStroke && optStr?.includes('draw')
            ? `stroke="${st.stroke}" stroke-width="1.5" ${st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''}`
            : ''
        } />`
      );
      expandBox(rx, ry, 4, 4);
      expandBox(rx + estW, ry + estH, 4, 4);
    }

    const textFill = st.textColor || '#0f172a';
    svgOverlayNodes.push(
      `<text x="${tx}" y="${ty}" fill="${textFill}" font-size="${fontSize}" font-weight="500" font-family="system-ui, -apple-system, 'Segoe UI', serif" text-anchor="${st.textAnchor}" dominant-baseline="${st.dominantBaseline}">${svgInner}</text>`
    );

    const leftPad = st.textAnchor === 'end' ? estW : st.textAnchor === 'middle' ? estW / 2 : 6;
    const rightPad = st.textAnchor === 'start' ? estW : st.textAnchor === 'middle' ? estW / 2 : 6;
    expandBox(tx - leftPad, ty - estH / 2, 6, 8);
    expandBox(tx + rightPad, ty + estH / 2, 6, 8);
  };

  // Pre-handle tkz-euclide macros that may not end with ';'
  let normalizedBody = bodyStr
    .replace(
      /\\tkzDefMidPoint\s*\(\s*([^,)]+)\s*,\s*([^)]+)\s*\)\s*\\tkzGetPoint\s*\{([^}]+)\}/g,
      (_, a, b, mName) => `\\coordinate (${mName.trim()}) at ($(${a.trim()})!0.5!(${b.trim()})$);`
    )
    .replace(
      /\\tkzDefPoint\s*(?:\[[^\]]*\])?\s*\(\s*([^,)]+)\s*,\s*([^)]+)\s*\)\s*\{([^}]+)\}\s*;?/g,
      (_, x, y, name) => `\\coordinate (${name.trim()}) at (${x.trim()},${y.trim()});`
    )
    .replace(
      /\\tkzDrawPolygon\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, opts, pts) => {
        const list = pts
          .split(',')
          .map((s: string) => `(${s.trim()})`)
          .join(' -- ');
        return `\\draw${opts || '[thick]'} ${list} -- cycle;`;
      }
    )
    .replace(
      /\\tkzDrawSegments\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, opts, pairsStr) => {
        const pairs = pairsStr.trim().split(/\s+/);
        return pairs
          .map((pr: string) => {
            const [p1, p2] = pr.split(',').map((x) => x.trim());
            return p1 && p2 ? `\\draw${opts || '[thick]'} (${p1}) -- (${p2});` : '';
          })
          .join('\n');
      }
    )
    .replace(
      /\\tkzDrawPoints\s*(?:\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, pts) =>
        pts
          .split(',')
          .map((p: string) => `\\fill (${p.trim()}) circle (2.2pt);`)
          .join('\n')
    )
    .replace(
      /\\tkzLabelPoint\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*\{([^}]*)\}\s*;?/g,
      (_, opts, pt, lbl) => `\\node${opts || '[below]'} at (${pt.trim()}) {${lbl}};`
    )
    .replace(
      /\\tkzLabelPoints\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, opts, pts) =>
        pts
          .split(',')
          .map((p: string) => `\\node${opts || '[below]'} at (${p.trim()}) {$${p.trim()}$};`)
          .join('\n')
    )
    .replace(
      /\\tkzMarkRightAngle\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, opts, pts) => `__TKZ_RIGHT_ANGLE__${opts || ''}(${pts});`
    )
    .replace(
      /\\tkzMarkAngle\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, opts, pts) => `__TKZ_ANGLE__${opts || ''}(${pts});`
    )
    .replace(
      /\\tkzMarkSegments?\s*(\[[^\]]*\])?\s*\(([^)]+)\)\s*;?/g,
      (_, opts, pts) => `__TKZ_MARK_SEG__${opts || ''}(${pts});`
    );

  // Mở rộng \foreach và tách nhãn node đặt ngay sau circle trước khi chia câu lệnh
  normalizedBody = expandTikzForeach(normalizedBody)
    .replace(
      /(\\(?:fill|draw|filldraw)(?:\s*\[[^\]]*\])?)\s*(\([^)]*\))\s*circle\s*(\([^)]*\))\s*node\s*(?:\[([^\]]*)\])?\s*\{([^{}]*)\}/g,
      (_m, cmd, pt, rad, nOpts, label) =>
        `${cmd} ${pt} circle ${rad}; \\node[${String(nOpts || 'above').replace(/=\s*[-\d.]+\s*(?:pt|cm|mm)?/g, '')}] at ${pt} {${label}}`
    )
    // Nhãn node đặt ngay sau điểm cuối của đường vẽ: `\draw (a) -- (b) node[below] {$x$};`
    .replace(
      /(\\draw(?:\s*\[[^\]]*\])?[^;{}]*?--\s*)(\([^)]*\))\s*node\s*(\[[^\]]*\])?\s*\{([^{}]*)\}\s*;/g,
      (_m, pre, pt, nOpts, label) =>
        `${pre}${pt}; \\node${nOpts ? nOpts.replace(/=\s*[-\d.]+\s*(?:pt|cm|mm)?/g, '') : '[below]'} at ${pt} {${label}};`
    );

  // Split statements by semicolon (ignoring semicolons inside {...})
  const statements: string[] = [];
  let braceDepth = 0;
  let bracketDepth = 0;
  let curStmt = '';
  for (let i = 0; i < normalizedBody.length; i++) {
    const ch = normalizedBody[i];
    if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);

    if (ch === ';' && braceDepth === 0 && bracketDepth === 0) {
      if (curStmt.trim()) statements.push(curStmt.trim());
      curStmt = '';
    } else {
      curStmt += ch;
    }
  }
  if (curStmt.trim()) statements.push(curStmt.trim());

  for (const stmt of statements) {
    // 1. \coordinate[opts] (Name) at (Expr)
    const coordMatch = stmt.match(
      /^\\coordinate\s*(?:\[([^\]]*)\])?\s*\(([^)]+)\)\s*at\s*(\(\$[^$]+\$\)|\([^)]+\))/
    );
    if (coordMatch) {
      const cOpts = coordMatch[1];
      const name = coordMatch[2].trim();
      const pt = resolveCoordExpr(coordMatch[3]);
      if (pt) {
        coords.set(name, pt);
        const sp = toSvg(pt);
        expandBox(sp.x, sp.y, 4, 4);
        if (cOpts && cOpts.includes('label=')) {
          const lm = cOpts.match(/label\s*=\s*(?:([^:,\]]+)\s*:)?\s*([^,\]]+)/);
          if (lm) {
            emitNodeLabel(pt, lm[1] || 'above', lm[2].trim());
          }
        }
      }
      continue;
    }

    // 2. \node[opts] (optionalName) at (Expr) {Label}
    const nodeMatch = stmt.match(
      /^\\node\s*(?:\[([^\]]*)\])?\s*(?:\(([^)]+)\)\s*)?at\s*(\(\$[^$]+\$\)|\([^)]+\))\s*\{([\s\S]*)\}$/
    );
    if (nodeMatch) {
      const optStr = nodeMatch[1];
      const nodeName = nodeMatch[2]?.trim();
      const pt = resolveCoordExpr(nodeMatch[3]);
      const content = nodeMatch[4];
      if (pt) {
        if (nodeName) coords.set(nodeName, pt);
        emitNodeLabel(pt, optStr, content);
      }
      continue;
    }

    // 3. __TKZ_RIGHT_ANGLE__[opts](P1,V,P2)
    const raMatch = stmt.match(/^__TKZ_RIGHT_ANGLE__(?:\[([^\]]*)\])?\(([^)]+)\)$/);
    if (raMatch) {
      const st = parseStyleOptions(raMatch[1], '\\draw');
      const [n1, nv, n2] = raMatch[2].split(',').map((s) => s.trim());
      const P1 = coords.get(n1);
      const V = coords.get(nv);
      const P2 = coords.get(n2);
      if (P1 && V && P2) {
        const sz = st.size || 0.28;
        const d1 = Math.hypot(P1.x - V.x, P1.y - V.y) || 1;
        const d2 = Math.hypot(P2.x - V.x, P2.y - V.y) || 1;
        const u1 = { x: ((P1.x - V.x) / d1) * sz, y: ((P1.y - V.y) / d1) * sz };
        const u2 = { x: ((P2.x - V.x) / d2) * sz, y: ((P2.y - V.y) / d2) * sz };
        const A1 = toSvg({ x: V.x + u1.x, y: V.y + u1.y });
        const Corner = toSvg({ x: V.x + u1.x + u2.x, y: V.y + u1.y + u2.y });
        const A2 = toSvg({ x: V.x + u2.x, y: V.y + u2.y });
        svgShapes.push(
          `<polyline points="${A1.x},${A1.y} ${Corner.x},${Corner.y} ${A2.x},${A2.y}" fill="none" stroke="${st.stroke}" stroke-width="1.6" stroke-linejoin="round" />`
        );
        expandBox(Corner.x, Corner.y);
      }
      continue;
    }

    // 4. __TKZ_ANGLE__[opts](P1,V,P2)
    const angMatch = stmt.match(/^__TKZ_ANGLE__(?:\[([^\]]*)\])?\(([^)]+)\)$/);
    if (angMatch) {
      const st = parseStyleOptions(angMatch[1], '\\draw');
      const [n1, nv, n2] = angMatch[2].split(',').map((s) => s.trim());
      const P1 = coords.get(n1);
      const V = coords.get(nv);
      const P2 = coords.get(n2);
      if (P1 && V && P2) {
        const rMath = st.size || 0.55;
        const rPx = Number((rMath * unitPx).toFixed(2));
        let a1 = Math.atan2(P1.y - V.y, P1.x - V.x);
        let a2 = Math.atan2(P2.y - V.y, P2.x - V.x);
        let diff = a2 - a1;
        while (diff <= -Math.PI) diff += 2 * Math.PI;
        while (diff > Math.PI) diff -= 2 * Math.PI;
        const startPt = toSvg({
          x: V.x + rMath * Math.cos(a1),
          y: V.y + rMath * Math.sin(a1),
        });
        const endPt = toSvg({
          x: V.x + rMath * Math.cos(a1 + diff),
          y: V.y + rMath * Math.sin(a1 + diff),
        });
        // In SVG (y-down), positive CCW math angle corresponds to sweep-flag = 0
        const sweep = diff >= 0 ? 0 : 1;
        svgShapes.push(
          `<path d="M ${startPt.x} ${startPt.y} A ${rPx} ${rPx} 0 0 ${sweep} ${endPt.x} ${endPt.y}" fill="none" stroke="${st.stroke}" stroke-width="${st.strokeWidth}" />`
        );
        expandBox(startPt.x, startPt.y, rPx * 0.4, rPx * 0.4);
        expandBox(endPt.x, endPt.y, rPx * 0.4, rPx * 0.4);
      }
      continue;
    }

    // 5. __TKZ_MARK_SEG__[mark=||](A,B C,D)
    const segMarkMatch = stmt.match(/^__TKZ_MARK_SEG__(?:\[([^\]]*)\])?\(([^)]+)\)$/);
    if (segMarkMatch) {
      const st = parseStyleOptions(segMarkMatch[1], '\\draw');
      const markType = st.mark || '|';
      const tickCount = markType === '|||' ? 3 : markType === '||' ? 2 : 1;
      const halfTick = (st.size || 0.13) * unitPx;
      const spacing = 4.5;

      const rawPairs = segMarkMatch[2].trim().split(/\s+/);
      for (const pr of rawPairs) {
        const [p1Name, p2Name] = pr.split(',').map((s) => s.trim());
        const A = coords.get(p1Name);
        const B = coords.get(p2Name);
        if (!A || !B) continue;
        const sA = toSvg(A);
        const sB = toSvg(B);
        const mx = (sA.x + sB.x) / 2;
        const my = (sA.y + sB.y) / 2;
        const dx = sB.x - sA.x;
        const dy = sB.y - sA.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;

        for (let k = 0; k < tickCount; k++) {
          const offset = (k - (tickCount - 1) / 2) * spacing;
          const cx = mx + ux * offset;
          const cy = my + uy * offset;
          const x1 = (cx - nx * halfTick).toFixed(2);
          const y1 = (cy - ny * halfTick).toFixed(2);
          const x2 = (cx + nx * halfTick).toFixed(2);
          const y2 = (cy + ny * halfTick).toFixed(2);
          svgShapes.push(
            `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${st.stroke}" stroke-width="1.9" stroke-linecap="round" />`
          );
        }
      }
      continue;
    }

    // 6. \draw / \fill / \filldraw path statements
    const pathCmdMatch = stmt.match(/^(\\(?:filldraw|draw|fill))\s*(?:\[([^\]]*)\])?\s*([\s\S]+)$/);
    if (pathCmdMatch) {
      const cmd = pathCmdMatch[1];
      const st = parseStyleOptions(pathCmdMatch[2], cmd);
      let rest = pathCmdMatch[3].trim();

      // Extract & emit any inline mid-segment nodes: `-- node[opts] {label} (B)`
      const inlineNodes: Array<{ opts?: string; label: string; atIndex: number }> = [];
      rest = rest.replace(
        /--\s*node\s*(?:\[([^\]]*)\])?\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}\s*(?=\()/g,
        (_, nOpts, nLbl, offset) => {
          inlineNodes.push({ opts: nOpts, label: nLbl, atIndex: offset });
          return '-- ';
        }
      );

      const opacityAttrs = `${
        st.fillOpacity !== undefined ? `fill-opacity="${st.fillOpacity}"` : ''
      } ${st.opacity !== undefined ? `opacity="${st.opacity}"` : ''}`.trim();

      // 6.0 Grid: (x1,y1) grid (x2,y2)
      const gridMatch = rest.match(
        /^(\(\$[^$]+\$\)|\([^)]+\))\s*grid\s*(?:\[[^\]]*\])?\s*(\(\$[^$]+\$\)|\([^)]+\))$/
      );
      if (gridMatch) {
        const p1 = resolveCoordExpr(gridMatch[1]);
        const p2 = resolveCoordExpr(gridMatch[2]);
        if (p1 && p2) {
          const xMin = Math.ceil(Math.min(p1.x, p2.x));
          const xMax = Math.floor(Math.max(p1.x, p2.x));
          const yMin = Math.ceil(Math.min(p1.y, p2.y));
          const yMax = Math.floor(Math.max(p1.y, p2.y));
          const gColor = st.stroke === '#0f172a' ? '#e2e8f0' : st.stroke;
          for (let gx = xMin; gx <= xMax; gx++) {
            const a = toSvg({ x: gx, y: Math.min(p1.y, p2.y) });
            const b = toSvg({ x: gx, y: Math.max(p1.y, p2.y) });
            svgShapes.push(
              `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${gColor}" stroke-width="0.9" ${opacityAttrs} />`
            );
            expandBox(a.x, a.y);
            expandBox(b.x, b.y);
          }
          for (let gy = yMin; gy <= yMax; gy++) {
            const a = toSvg({ x: Math.min(p1.x, p2.x), y: gy });
            const b = toSvg({ x: Math.max(p1.x, p2.x), y: gy });
            svgShapes.push(
              `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${gColor}" stroke-width="0.9" ${opacityAttrs} />`
            );
            expandBox(a.x, a.y);
            expandBox(b.x, b.y);
          }
        }
        continue;
      }

      // 6.1 Function Plot: plot (\x, {expr}) OR shaded area `(x1,y1) -- plot (\x, {expr}) -- (x2,y2) -- cycle`
      const plotMatch = rest.match(
        /^(?:(\([^)]+\))\s*--\s*)?plot\s*\(\s*\\x\s*,\s*\{([^}]+)\}\s*\)(?:\s*--\s*(\([^)]+\)))?(?:\s*--\s*(cycle))?$/
      );
      if (plotMatch) {
        const prePt = plotMatch[1] ? resolveCoordExpr(plotMatch[1]) : null;
        const expr = plotMatch[2];
        const postPt = plotMatch[3] ? resolveCoordExpr(plotMatch[3]) : null;
        const isClosed = Boolean(plotMatch[4]);
        const [dMin, dMax] = st.domain || [-3, 3];
        const samples = st.samples || 56;
        const pts: Pt[] = [];
        if (prePt) pts.push(prePt);
        for (let k = 0; k <= samples; k++) {
          const xv = dMin + ((dMax - dMin) * k) / samples;
          const yv = evalTikzMathExpr(expr, xv);
          if (Number.isFinite(yv) && Math.abs(yv) <= 25) {
            pts.push({ x: xv, y: yv });
          }
        }
        if (postPt) pts.push(postPt);
        if (pts.length >= 2) {
          const svgPts = pts.map(toSvg);
          for (const sp of svgPts) expandBox(sp.x, sp.y, 6, 6);
          const dParts = svgPts.map((sp, idx) => `${idx === 0 ? 'M' : 'L'} ${sp.x} ${sp.y}`);
          if (isClosed) dParts.push('Z');
          svgShapes.push(
            `<path d="${dParts.join(' ')}" fill="${st.hasFill ? st.fill : 'none'}" stroke="${
              st.hasStroke ? st.stroke : 'none'
            }" stroke-width="${st.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" ${
              st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
            } ${opacityAttrs} />`
          );
        }
        continue;
      }

      // 6.2 Circular Sector (Hình quạt tròn): (O) -- (a1:r) arc (a1:a2:r) -- cycle
      const sectorMatch = rest.match(
        /^(\([^)]+\))\s*--\s*\(\s*([-\d.]+)\s*:\s*([-\d.]+)\s*\)\s*arc\s*\(\s*([-\d.]+)\s*:\s*([-\d.]+)\s*:\s*([-\d.]+)\s*\)\s*--\s*cycle$/
      );
      if (sectorMatch) {
        const cPt = resolveCoordExpr(sectorMatch[1]);
        const deg1 = parseFloat(sectorMatch[4]);
        const deg2 = parseFloat(sectorMatch[5]);
        const rMath = parseDimToMathUnits(sectorMatch[6]);
        if (cPt) {
          const sC = toSvg(cPt);
          const s1 = toSvg({
            x: cPt.x + rMath * Math.cos((deg1 * Math.PI) / 180),
            y: cPt.y + rMath * Math.sin((deg1 * Math.PI) / 180),
          });
          const s2 = toSvg({
            x: cPt.x + rMath * Math.cos((deg2 * Math.PI) / 180),
            y: cPt.y + rMath * Math.sin((deg2 * Math.PI) / 180),
          });
          const rPx = Number((rMath * unitPx).toFixed(2));
          const deltaDeg = deg2 - deg1;
          const largeArc = Math.abs(deltaDeg) > 180 ? 1 : 0;
          const sweep = deltaDeg >= 0 ? 0 : 1;
          svgShapes.push(
            `<path d="M ${sC.x} ${sC.y} L ${s1.x} ${s1.y} A ${rPx} ${rPx} 0 ${largeArc} ${sweep} ${s2.x} ${s2.y} Z" fill="${
              st.hasFill ? st.fill : 'none'
            }" stroke="${st.hasStroke ? st.stroke : 'none'}" stroke-width="${st.strokeWidth}" ${opacityAttrs} />`
          );
          expandBox(sC.x - rPx, sC.y - rPx, 6, 6);
          expandBox(sC.x + rPx, sC.y + rPx, 6, 6);
        }
        continue;
      }

      // 6A. Circle: (Center) circle (radius) or circle[radius=...]
      const circleMatch = rest.match(
        /^(\(\$[^$]+\$\)|\([^)]+\))\s*circle\s*(?:\(([^)]+)\)|\[\s*radius\s*=\s*([^\]]+)\s*\])?$/
      );
      if (circleMatch) {
        const cPt = resolveCoordExpr(circleMatch[1]);
        const rRaw = circleMatch[2] || circleMatch[3] || '2pt';
        if (cPt) {
          const sc = toSvg(cPt);
          const rPx = Math.max(2.5, Number((parseDimToMathUnits(rRaw) * unitPx).toFixed(2)));
          svgShapes.push(
            `<circle cx="${sc.x}" cy="${sc.y}" r="${rPx}" fill="${st.hasFill ? st.fill : 'none'}" stroke="${
              st.hasStroke ? st.stroke : 'none'
            }" stroke-width="${st.hasStroke ? st.strokeWidth : 0}" ${
              st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
            } />`
          );
          expandBox(sc.x - rPx, sc.y - rPx, 6, 6);
          expandBox(sc.x + rPx, sc.y + rPx, 6, 6);
        }
        continue;
      }

      // 6B. Ellipse (Venn diagrams): (Center) ellipse (rx and ry)
      const ellipseMatch = rest.match(
        /^(\(\$[^$]+\$\)|\([^)]+\))\s*ellipse\s*(?:\(\s*([^\s)]+)\s+and\s+([^\s)]+)\s*\)|\[\s*x\s*radius\s*=\s*([^,\]]+)\s*,\s*y\s*radius\s*=\s*([^\]]+)\])?$/i
      );
      if (ellipseMatch) {
        const cPt = resolveCoordExpr(ellipseMatch[1]);
        const rxRaw = ellipseMatch[2] || ellipseMatch[4] || '2';
        const ryRaw = ellipseMatch[3] || ellipseMatch[5] || '1.2';
        if (cPt) {
          const sc = toSvg(cPt);
          const rx = Number((parseDimToMathUnits(rxRaw) * unitPx).toFixed(2));
          const ry = Number((parseDimToMathUnits(ryRaw) * unitPx).toFixed(2));
          svgShapes.push(
            `<ellipse cx="${sc.x}" cy="${sc.y}" rx="${rx}" ry="${ry}" fill="${
              st.hasFill ? st.fill : 'none'
            }" stroke="${st.hasStroke ? st.stroke : 'none'}" stroke-width="${st.strokeWidth}" ${
              st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
            } />`
          );
          expandBox(sc.x - rx, sc.y - ry, 8, 8);
          expandBox(sc.x + rx, sc.y + ry, 8, 8);
        }
        continue;
      }

      // 6C. Rectangle: (P1) rectangle (P2)
      const rectMatch = rest.match(/^(\(\$[^$]+\$\)|\([^)]+\))\s*rectangle\s*(\(\$[^$]+\$\)|\([^)]+\))$/);
      if (rectMatch) {
        const p1 = resolveCoordExpr(rectMatch[1]);
        const p2 = resolveCoordExpr(rectMatch[2]);
        if (p1 && p2) {
          const s1 = toSvg(p1);
          const s2 = toSvg(p2);
          const x = Math.min(s1.x, s2.x);
          const y = Math.min(s1.y, s2.y);
          const w = Math.abs(s2.x - s1.x);
          const h = Math.abs(s2.y - s1.y);
          const rx = st.roundedRadius || 0;
          svgShapes.push(
            `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${
              st.hasFill ? st.fill : 'none'
            }" stroke="${st.hasStroke ? st.stroke : 'none'}" stroke-width="${st.strokeWidth}" ${
              st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
            } />`
          );
          expandBox(x, y, 6, 6);
          expandBox(x + w, y + h, 6, 6);
        }
        continue;
      }

      // 6D. Arc (circular OR elliptical for 3D cones/cylinders/spheres):
      // `(Start) arc (a1:a2:r)` OR `(Start) arc (a1:a2:rx and ry)` OR `(Center) ++(a1:r) arc (a1:a2:r)`
      const ellArcMatch = rest.match(
        /^(\(\$[^$]+\$\)|\([^)]+\))\s*arc\s*\(\s*([-\d.]+)\s*:\s*([-\d.]+)\s*:\s*([-\d.]+)(?:cm|pt)?\s+and\s+([-\d.]+)(?:cm|pt)?\s*\)$/i
      );
      if (ellArcMatch) {
        const startMath = resolveCoordExpr(ellArcMatch[1]);
        const deg1 = parseFloat(ellArcMatch[2]);
        const deg2 = parseFloat(ellArcMatch[3]);
        const rxMath = parseDimToMathUnits(ellArcMatch[4]);
        const ryMath = parseDimToMathUnits(ellArcMatch[5]);
        if (startMath) {
          const rad1 = (deg1 * Math.PI) / 180;
          const rad2 = (deg2 * Math.PI) / 180;
          const centerMath = {
            x: startMath.x - rxMath * Math.cos(rad1),
            y: startMath.y - ryMath * Math.sin(rad1),
          };
          const endMath = {
            x: centerMath.x + rxMath * Math.cos(rad2),
            y: centerMath.y + ryMath * Math.sin(rad2),
          };
          const sStart = toSvg(startMath);
          const sEnd = toSvg(endMath);
          const rxPx = Number((rxMath * unitPx).toFixed(2));
          const ryPx = Number((ryMath * unitPx).toFixed(2));
          const deltaDeg = deg2 - deg1;
          const largeArc = Math.abs(deltaDeg) > 180 ? 1 : 0;
          const sweep = deltaDeg >= 0 ? 0 : 1;
          svgShapes.push(
            `<path d="M ${sStart.x} ${sStart.y} A ${rxPx} ${ryPx} 0 ${largeArc} ${sweep} ${sEnd.x} ${sEnd.y}" fill="${
              st.hasFill ? st.fill : 'none'
            }" stroke="${st.hasStroke ? st.stroke : 'none'}" stroke-width="${st.strokeWidth}" ${
              st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
            } ${opacityAttrs} />`
          );
          expandBox(sStart.x, sStart.y, 8, ryPx * 0.6);
          expandBox(sEnd.x, sEnd.y, 8, ryPx * 0.6);
        }
        continue;
      }

      const relArcMatch = rest.match(
        /^(\(\$[^$]+\$\)|\([^)]+\))\s*\+\+\s*\(\s*([-\d.]+)\s*:\s*([-\d.]+)(?:cm|pt)?\s*\)\s*arc\s*\(\s*([-\d.]+)\s*:\s*([-\d.]+)\s*:\s*([-\d.]+)(?:cm|pt)?\s*\)$/
      );
      const directArcMatch = !relArcMatch
        ? rest.match(
            /^(\(\$[^$]+\$\)|\([^)]+\))\s*arc\s*\(\s*([-\d.]+)\s*:\s*([-\d.]+)\s*:\s*([-\d.]+)(?:cm|pt)?\s*\)$/
          )
        : null;

      if (relArcMatch || directArcMatch) {
        let startMath: Pt | null = null;
        let deg1 = 0;
        let deg2 = 0;
        let rMath = 0.5;

        if (relArcMatch) {
          const base = resolveCoordExpr(relArcMatch[1]);
          const offDeg = parseFloat(relArcMatch[2]);
          const offR = parseDimToMathUnits(relArcMatch[3]);
          deg1 = parseFloat(relArcMatch[4]);
          deg2 = parseFloat(relArcMatch[5]);
          rMath = parseDimToMathUnits(relArcMatch[6]);
          if (base) {
            startMath = {
              x: base.x + offR * Math.cos((offDeg * Math.PI) / 180),
              y: base.y + offR * Math.sin((offDeg * Math.PI) / 180),
            };
          }
        } else if (directArcMatch) {
          startMath = resolveCoordExpr(directArcMatch[1]);
          deg1 = parseFloat(directArcMatch[2]);
          deg2 = parseFloat(directArcMatch[3]);
          rMath = parseDimToMathUnits(directArcMatch[4]);
        }

        if (startMath) {
          const rad1 = (deg1 * Math.PI) / 180;
          const rad2 = (deg2 * Math.PI) / 180;
          const centerMath = {
            x: startMath.x - rMath * Math.cos(rad1),
            y: startMath.y - rMath * Math.sin(rad1),
          };
          const endMath = {
            x: centerMath.x + rMath * Math.cos(rad2),
            y: centerMath.y + rMath * Math.sin(rad2),
          };
          const sStart = toSvg(startMath);
          const sEnd = toSvg(endMath);
          const rPx = Number((rMath * unitPx).toFixed(2));
          const deltaDeg = deg2 - deg1;
          const largeArc = Math.abs(deltaDeg) > 180 ? 1 : 0;
          const sweep = deltaDeg >= 0 ? 0 : 1;

          svgShapes.push(
            `<path d="M ${sStart.x} ${sStart.y} A ${rPx} ${rPx} 0 ${largeArc} ${sweep} ${sEnd.x} ${sEnd.y}" fill="${
              st.hasFill ? st.fill : 'none'
            }" stroke="${st.hasStroke ? st.stroke : 'none'}" stroke-width="${st.strokeWidth}" ${
              st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
            } />`
          );
          expandBox(sStart.x, sStart.y, rPx * 0.4, rPx * 0.4);
          expandBox(sEnd.x, sEnd.y, rPx * 0.4, rPx * 0.4);
        }
        continue;
      }

      // 6E. General Polyline / Polygon / Multi-subpath: `(A) -- (B) -- (C) -- cycle` or `(A) -- (B) (C) -- (D)`
      const tokenMatcher = /(\(\$[^$]+\$\)|\([^)]+\)|--|cycle)/g;
      const rawTokens = rest.match(tokenMatcher) || [];
      let currentSubpath: Pt[] = [];
      let closedSubpath = false;
      const allFirstSegMidpoints: Pt[] = [];

      const flushSubpath = () => {
        if (currentSubpath.length < 2) {
          currentSubpath = [];
          closedSubpath = false;
          return;
        }
        if (currentSubpath.length >= 2) {
          allFirstSegMidpoints.push({
            x: (currentSubpath[0].x + currentSubpath[1].x) / 2,
            y: (currentSubpath[0].y + currentSubpath[1].y) / 2,
          });
        }
        const svgPts = currentSubpath.map(toSvg);
        for (const sp of svgPts) expandBox(sp.x, sp.y, 6, 6);
        const dParts = svgPts.map((sp, idx) => `${idx === 0 ? 'M' : 'L'} ${sp.x} ${sp.y}`);
        if (closedSubpath) dParts.push('Z');

        const markerStartAttr =
          st.arrowStart === 'arrow'
            ? `marker-start="url(#tikz-arrow-start)"`
            : st.arrowStart === 'bar'
            ? `marker-start="url(#tikz-bar)"`
            : '';
        const markerEndAttr =
          st.arrowEnd === 'arrow'
            ? `marker-end="url(#tikz-arrow-end)"`
            : st.arrowEnd === 'bar'
            ? `marker-end="url(#tikz-bar)"`
            : '';

        svgShapes.push(
          `<path d="${dParts.join(' ')}" fill="${st.hasFill ? st.fill : 'none'}" stroke="${
            st.hasStroke ? st.stroke : 'none'
          }" stroke-width="${st.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" ${
            st.dashArray ? `stroke-dasharray="${st.dashArray}"` : ''
          } ${opacityAttrs} ${markerStartAttr} ${markerEndAttr} />`
        );

        currentSubpath = [];
        closedSubpath = false;
      };

      let expectJoin = false;
      for (const tk of rawTokens) {
        if (tk === '--') {
          expectJoin = true;
        } else if (tk === 'cycle') {
          closedSubpath = true;
          flushSubpath();
          expectJoin = false;
        } else {
          const pt = resolveCoordExpr(tk);
          if (pt) {
            if (!expectJoin && currentSubpath.length > 0) {
              flushSubpath();
            }
            currentSubpath.push(pt);
            expectJoin = false;
          }
        }
      }
      flushSubpath();

      if (inlineNodes.length > 0 && allFirstSegMidpoints.length > 0) {
        inlineNodes.forEach((inNode, idx) => {
          const mp = allFirstSegMidpoints[Math.min(idx, allFirstSegMidpoints.length - 1)];
          emitNodeLabel(mp, inNode.opts || 'above', inNode.label);
        });
      }
      continue;
    }
  }

  const totalElements = svgShapes.length + svgOverlayNodes.length;
  if (totalElements === 0 || !Number.isFinite(minX)) {
    return null;
  }

  const pad = 16;
  const vx = Math.floor(minX - pad);
  const vy = Math.floor(minY - pad);
  const vw = Math.max(80, Math.ceil(maxX - minX + pad * 2));
  const vh = Math.max(50, Math.ceil(maxY - minY + pad * 2));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" role="img" aria-label="Hình vẽ Hình học LaTeX">
  <defs>
    <marker id="tikz-arrow-end" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="context-stroke" />
    </marker>
    <marker id="tikz-arrow-start" viewBox="0 0 10 10" refX="1.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 10 1.5 L 1 5 L 10 8.5 z" fill="context-stroke" />
    </marker>
    <marker id="tikz-bar" viewBox="0 0 10 14" refX="5" refY="7" markerWidth="5" markerHeight="8" orient="auto">
      <line x1="5" y1="1" x2="5" y2="13" stroke="context-stroke" stroke-width="2.2" />
    </marker>
  </defs>
  ${svgShapes.join('\n  ')}
  ${svgOverlayNodes.join('\n  ')}
</svg>`;

  return {
    svg,
    width: vw,
    height: vh,
    elementCount: totalElements,
    warnings,
  };
}
