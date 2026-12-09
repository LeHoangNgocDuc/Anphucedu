import { validateKatexLatex } from './wmf-mathtype';

type XmlOrderedNode = Record<string, unknown>;

const UNICODE_TO_LATEX_MAP: Array<[RegExp, string]> = [
  [/−/g, '-'],
  [/–/g, '-'],
  [/×/g, ' \\times '],
  [/÷/g, ' \\div '],
  [/±/g, ' \\pm '],
  [/∓/g, ' \\mp '],
  [/≤/g, ' \\le '],
  [/≥/g, ' \\ge '],
  [/≠/g, ' \\neq '],
  [/≈/g, ' \\approx '],
  [/∞/g, ' \\infty '],
  [/⋅/g, ' \\cdot '],
  [/⋮/g, ' \\vdots '],
  [/⇒/g, ' \\Rightarrow '],
  [/⇔/g, ' \\Leftrightarrow '],
  [/→/g, ' \\rightarrow '],
  [/∈/g, ' \\in '],
  [/∉/g, ' \\notin '],
  [/⊂/g, ' \\subset '],
  [/⊆/g, ' \\subseteq '],
  [/∪/g, ' \\cup '],
  [/∩/g, ' \\cap '],
  [/∅/g, ' \\varnothing '],
  [/∠/g, ' \\angle '],
  [/⊥/g, ' \\perp '],
  [/∥/g, ' \\parallel '],
  [/△|∆/g, ' \\triangle '],
  [/°/g, '^\\circ '],
  [/π/g, '\\pi '],
  [/α/g, '\\alpha '],
  [/β/g, '\\beta '],
  [/γ/g, '\\gamma '],
  [/Δ/g, '\\Delta '],
  [/ℕ/g, '\\mathbb{N}'],
  [/ℤ/g, '\\mathbb{Z}'],
  [/ℚ/g, '\\mathbb{Q}'],
  [/ℝ/g, '\\mathbb{R}'],
];

function localTag(tagName: string): string {
  const idx = tagName.indexOf(':');
  return idx === -1 ? tagName : tagName.slice(idx + 1);
}

function getAttrs(node: XmlOrderedNode): Record<string, string> {
  const raw = node[':@'];
  if (!raw || typeof raw !== 'object') return {};
  return raw as Record<string, string>;
}

function getAttrVal(node: XmlOrderedNode, attrLocalName = 'val'): string | undefined {
  const attrs = getAttrs(node);
  for (const [k, v] of Object.entries(attrs)) {
    const clean = k.startsWith('@_') ? k.slice(2) : k;
    if (clean === attrLocalName || clean.endsWith(`:${attrLocalName}`)) {
      return String(v);
    }
  }
  return undefined;
}

function findFirstChild(children: XmlOrderedNode[], targetLocal: string): XmlOrderedNode[] | null {
  for (const child of children) {
    for (const [k, v] of Object.entries(child)) {
      if (k === ':@' || k === '#text') continue;
      if (localTag(k) === targetLocal && Array.isArray(v)) {
        return v as XmlOrderedNode[];
      }
    }
  }
  return null;
}

function findPropertyVal(propChildren: XmlOrderedNode[] | null, propTag: string): string | undefined {
  if (!propChildren) return undefined;
  for (const item of propChildren) {
    for (const [k] of Object.entries(item)) {
      if (k === ':@' || k === '#text') continue;
      if (localTag(k) === propTag) {
        return getAttrVal(item, 'val');
      }
    }
  }
  return undefined;
}

function escapeMathText(text: string): string {
  let out = text
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/%/g, '\\%')
    .replace(/#/g, '\\#')
    .replace(/&/g, '\\&');

  for (const [re, rep] of UNICODE_TO_LATEX_MAP) {
    out = out.replace(re, rep);
  }
  return out;
}

function mapDelimiter(ch: string | undefined, defaultCh: string): string {
  if (ch === undefined) return defaultCh;
  if (ch === '') return '.';
  if (ch === '{') return '\\{';
  if (ch === '}') return '\\}';
  if (ch === '|') return '|';
  if (ch === '‖') return '\\|';
  if (ch === '⌊') return '\\lfloor ';
  if (ch === '⌋') return '\\rfloor ';
  if (ch === '⌈') return '\\lceil ';
  if (ch === '⌉') return '\\rceil ';
  return ch;
}

function convertOmmlChildren(nodes: XmlOrderedNode[], state: { hasUnknown: boolean }): string {
  const parts: string[] = [];

  for (const node of nodes) {
    if ('#text' in node && node['#text'] !== undefined) {
      parts.push(escapeMathText(String(node['#text'])));
      continue;
    }

    for (const [tag, rawVal] of Object.entries(node)) {
      if (tag === ':@' || tag === '#text') continue;
      const children = Array.isArray(rawVal) ? (rawVal as XmlOrderedNode[]) : [];
      const lt = localTag(tag);

      if (lt.endsWith('Pr') || lt === 'argPr' || lt === 'ctrlPr') {
        continue;
      }

      switch (lt) {
        case 'oMathPara':
        case 'oMath':
        case 'e':
        case 'num':
        case 'den':
        case 'deg':
        case 'sub':
        case 'sup':
        case 'lim':
        case 'fName':
        case 'box':
        case 'borderBox':
        case 'phant': {
          parts.push(convertOmmlChildren(children, state));
          break;
        }
        case 'r': {
          // Check if normal text run (m:nor)
          const rPr = findFirstChild(children, 'rPr');
          const isNormalText = rPr && findFirstChild(rPr, 'nor') !== null;
          const inner = convertOmmlChildren(children, state);
          if (isNormalText && inner.trim()) {
            parts.push(`\\text{${inner}}`);
          } else {
            parts.push(inner);
          }
          break;
        }
        case 't': {
          const txt = children
            .map((c) => ('#text' in c && c['#text'] !== undefined ? String(c['#text']) : ''))
            .join('');
          parts.push(escapeMathText(txt));
          break;
        }
        case 'f': {
          const fPr = findFirstChild(children, 'fPr');
          const fType = findPropertyVal(fPr, 'type');
          const num = convertOmmlChildren(findFirstChild(children, 'num') || [], state);
          const den = convertOmmlChildren(findFirstChild(children, 'den') || [], state);
          if (fType === 'lin') {
            parts.push(`${num}/${den}`);
          } else if (fType === 'noBar') {
            parts.push(`\\binom{${num}}{${den}}`);
          } else {
            parts.push(`\\dfrac{${num}}{${den}}`);
          }
          break;
        }
        case 'rad': {
          const radPr = findFirstChild(children, 'radPr');
          const degHide = findPropertyVal(radPr, 'degHide');
          const degNodes = findFirstChild(children, 'deg');
          const deg = degNodes ? convertOmmlChildren(degNodes, state).trim() : '';
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          if (deg && degHide !== '1' && degHide !== 'on' && degHide !== 'true') {
            parts.push(`\\sqrt[${deg}]{${e}}`);
          } else {
            parts.push(`\\sqrt{${e}}`);
          }
          break;
        }
        case 'sSup': {
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          const sup = convertOmmlChildren(findFirstChild(children, 'sup') || [], state);
          parts.push(`{${e}}^{${sup}}`);
          break;
        }
        case 'sSub': {
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          const sub = convertOmmlChildren(findFirstChild(children, 'sub') || [], state);
          parts.push(`{${e}}_{${sub}}`);
          break;
        }
        case 'sSubSup': {
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          const sub = convertOmmlChildren(findFirstChild(children, 'sub') || [], state);
          const sup = convertOmmlChildren(findFirstChild(children, 'sup') || [], state);
          parts.push(`{${e}}_{${sub}}^{${sup}}`);
          break;
        }
        case 'sPre': {
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          const sub = convertOmmlChildren(findFirstChild(children, 'sub') || [], state);
          const sup = convertOmmlChildren(findFirstChild(children, 'sup') || [], state);
          parts.push(`{}^{${sup}}_{${sub}}{${e}}`);
          break;
        }
        case 'd': {
          const dPr = findFirstChild(children, 'dPr');
          const begChr = mapDelimiter(findPropertyVal(dPr, 'begChr'), '(');
          const endChr = mapDelimiter(findPropertyVal(dPr, 'endChr'), ')');
          const sepChr = findPropertyVal(dPr, 'sepChr') ?? '|';
          const eSegments: string[] = [];
          for (const ch of children) {
            for (const [ck, cv] of Object.entries(ch)) {
              if (ck !== ':@' && localTag(ck) === 'e' && Array.isArray(cv)) {
                eSegments.push(convertOmmlChildren(cv as XmlOrderedNode[], state));
              }
            }
          }
          const inner = eSegments.join(` ${sepChr} `);
          parts.push(`\\left${begChr}${inner}\\right${endChr}`);
          break;
        }
        case 'eqArr': {
          const rows: string[] = [];
          for (const ch of children) {
            for (const [ck, cv] of Object.entries(ch)) {
              if (ck !== ':@' && localTag(ck) === 'e' && Array.isArray(cv)) {
                rows.push(convertOmmlChildren(cv as XmlOrderedNode[], state));
              }
            }
          }
          parts.push(`\\begin{array}{l}${rows.join(' \\\\ ')}\\end{array}`);
          break;
        }
        case 'm': {
          const matrixRows: string[] = [];
          for (const ch of children) {
            for (const [ck, cv] of Object.entries(ch)) {
              if (ck !== ':@' && localTag(ck) === 'mr' && Array.isArray(cv)) {
                const rowCells: string[] = [];
                for (const cell of cv as XmlOrderedNode[]) {
                  for (const [cellK, cellV] of Object.entries(cell)) {
                    if (cellK !== ':@' && localTag(cellK) === 'e' && Array.isArray(cellV)) {
                      rowCells.push(convertOmmlChildren(cellV as XmlOrderedNode[], state));
                    }
                  }
                }
                matrixRows.push(rowCells.join(' & '));
              }
            }
          }
          parts.push(`\\begin{matrix}${matrixRows.join(' \\\\ ')}\\end{matrix}`);
          break;
        }
        case 'nary': {
          const naryPr = findFirstChild(children, 'naryPr');
          const chr = findPropertyVal(naryPr, 'chr') || '∑';
          const subHide = findPropertyVal(naryPr, 'subHide');
          const supHide = findPropertyVal(naryPr, 'supHide');
          const sub = convertOmmlChildren(findFirstChild(children, 'sub') || [], state).trim();
          const sup = convertOmmlChildren(findFirstChild(children, 'sup') || [], state).trim();
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);

          let op = '\\sum';
          if (chr === '∏') op = '\\prod';
          else if (chr === '∫') op = '\\int';
          else if (chr === '⋃') op = '\\bigcup';
          else if (chr === '⋂') op = '\\bigcap';

          let limits = '';
          if (sub && subHide !== '1' && subHide !== 'on') limits += `_{${sub}}`;
          if (sup && supHide !== '1' && supHide !== 'on') limits += `^{${sup}}`;
          parts.push(`${op}${limits}{${e}}`);
          break;
        }
        case 'acc': {
          const accPr = findFirstChild(children, 'accPr');
          const chr = findPropertyVal(accPr, 'chr') || 'ˆ';
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          if (chr === '→' || chr === '\u20d7') {
            parts.push(`\\overrightarrow{${e}}`);
          } else if (chr === '¯' || chr === '\u0304' || chr === '\u0305') {
            parts.push(`\\overline{${e}}`);
          } else if (chr === '~' || chr === '\u0303') {
            parts.push(`\\widetilde{${e}}`);
          } else if (chr === '\u0307') {
            parts.push(`\\dot{${e}}`);
          } else {
            parts.push(`\\widehat{${e}}`);
          }
          break;
        }
        case 'bar': {
          const barPr = findFirstChild(children, 'barPr');
          const posVal = findPropertyVal(barPr, 'pos');
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          if (posVal === 'bot') {
            parts.push(`\\underline{${e}}`);
          } else {
            parts.push(`\\overline{${e}}`);
          }
          break;
        }
        case 'groupChr': {
          const gPr = findFirstChild(children, 'groupChrPr');
          const posVal = findPropertyVal(gPr, 'pos');
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          if (posVal === 'top') {
            parts.push(`\\overbrace{${e}}`);
          } else {
            parts.push(`\\underbrace{${e}}`);
          }
          break;
        }
        case 'limLow': {
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state).trim();
          const lim = convertOmmlChildren(findFirstChild(children, 'lim') || [], state).trim();
          const cleanE = e === 'lim' ? '\\lim' : e;
          parts.push(`${cleanE}_{${lim}}`);
          break;
        }
        case 'limUpp': {
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          const lim = convertOmmlChildren(findFirstChild(children, 'lim') || [], state);
          parts.push(`\\overset{${lim}}{${e}}`);
          break;
        }
        case 'func': {
          let fName = convertOmmlChildren(findFirstChild(children, 'fName') || [], state).trim();
          const e = convertOmmlChildren(findFirstChild(children, 'e') || [], state);
          if (/^(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|ln|log|lim|max|min|gcd)$/i.test(fName)) {
            fName = `\\${fName.toLowerCase()}`;
          }
          parts.push(`${fName}{${e}}`);
          break;
        }
        default: {
          if (children.length > 0) {
            parts.push(convertOmmlChildren(children, state));
          } else {
            state.hasUnknown = true;
          }
          break;
        }
      }
    }
  }

  return parts.join('');
}

export function convertOmmlNodeToLatex(
  children: XmlOrderedNode[],
  displayMode = false
): { latex: string; isValidKatex: boolean; needsReview: boolean } {
  const state = { hasUnknown: false };
  const raw = convertOmmlChildren(children, state).replace(/\s+/g, ' ').trim();
  const isValid = validateKatexLatex(raw, displayMode);
  return {
    latex: raw,
    isValidKatex: isValid,
    needsReview: !isValid || state.hasUnknown,
  };
}
