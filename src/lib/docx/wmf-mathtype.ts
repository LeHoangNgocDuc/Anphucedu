import katex from 'katex';

export interface ExtractedMathResult {
  latex: string | null;
  isValidKatex: boolean;
  svgFallback: Buffer | null;
  needsReview: boolean;
  sourceKind: 'wmf_tex_comment' | 'ole_mtef' | 'wmf_svg_fallback' | 'unreadable';
}

/**
 * Unwraps redundant outer curly braces `{...}` produced by MathType TeX translator
 * ONLY when the opening `{` at index 0 matches the closing `}` at the last index.
 */
export function normalizeMathTypeLatex(raw: string): string {
  let s = raw.replace(/\r\n?/g, '\n').trim();
  // Strip outer $...$ if present
  if (s.startsWith('$$') && s.endsWith('$$') && s.length > 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length > 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length > 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('$') && s.endsWith('$') && s.length > 2) {
    s = s.slice(1, -1).trim();
  }

  // Unwrap balanced outer { ... }
  while (s.startsWith('{') && s.endsWith('}')) {
    let depth = 0;
    let balancedUntilEnd = true;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\') {
        i++; // skip escaped char
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0 && i < s.length - 1) {
          balancedUntilEnd = false;
          break;
        }
      }
    }
    if (balancedUntilEnd && depth === 0) {
      s = s.slice(1, -1).trim();
    } else {
      break;
    }
  }

  // Normalize MathType-specific macros that KaTeX expects in standard LaTeX form
  s = s
    .replace(/\\operatorname\{([^{}]+)\}/g, '\\text{$1}')
    .replace(/\\overset\{\\frown\}\{([^{}]+)\}/g, '\\widehat{$1}')
    .replace(/\\stackrel\{\\frown\}\{([^{}]+)\}/g, '\\widehat{$1}');

  return s.trim();
}

export function validateKatexLatex(latex: string, displayMode = false): boolean {
  if (!latex.trim()) return false;
  try {
    katex.renderToString(latex, {
      throwOnError: true,
      displayMode,
      strict: false,
      trust: false,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts MathType's embedded TeX Input Language comment from a WMF buffer.
 * Handles BOTH multi-record AppsMFCC chunks (for long equations > 2KB) AND direct byte scan.
 */
export function extractTexFromWmfBuffer(wmf: Buffer): string | null {
  // 1. Reassemble AppsMFCC chunks across WMF META_ESCAPE (0x0626) MFCOMMENT (0x000F) records
  const chunksBySig = new Map<string, Buffer[]>();
  let offset = 0;
  // Skip Aldus Placeable Metafile header (22 bytes) if magic == 0x9AC6CDD7
  if (wmf.length >= 22 && wmf.readUInt32LE(0) === 0x9ac6cdd7) {
    offset = 22;
  }
  // Skip Standard 18-byte WMF header
  if (offset + 18 <= wmf.length) {
    const headerSizeWords = wmf.readUInt16LE(offset + 2);
    const headerBytes = headerSizeWords * 2;
    if (headerBytes >= 18 && offset + headerBytes <= wmf.length) {
      offset += headerBytes;
    }
  }

  while (offset + 6 <= wmf.length) {
    const sizeWords = wmf.readUInt32LE(offset);
    const func = wmf.readUInt16LE(offset + 4);
    const byteLen = sizeWords * 2;
    if (sizeWords < 3 || byteLen <= 0 || offset + byteLen > wmf.length) {
      break;
    }
    if (func === 0x0000) break; // META_EOF

    // META_ESCAPE = 0x0626, MFCOMMENT = 0x000F
    if (func === 0x0626 && offset + 10 <= wmf.length) {
      const escType = wmf.readUInt16LE(offset + 6);
      const commentLen = wmf.readUInt16LE(offset + 8);
      if (escType === 0x000f && offset + 10 + commentLen <= offset + byteLen) {
        const commentBuf = wmf.subarray(offset + 10, offset + 10 + commentLen);
        if (
          commentBuf.length > 18 &&
          commentBuf.subarray(0, 8).toString('ascii') === 'AppsMFCC'
        ) {
          // AppsMFCC(8) + ver(uint16=1) + totalLen(uint32LE) + dataLen(uint32LE) + null-terminated signature + payload
          const dataLen = commentBuf.readUInt32LE(14);
          const zeroPos = commentBuf.indexOf(0x00, 18);
          if (zeroPos !== -1 && zeroPos + 1 + dataLen <= commentBuf.length) {
            const sig = commentBuf.subarray(18, zeroPos).toString('ascii');
            const payload = commentBuf.subarray(zeroPos + 1, zeroPos + 1 + dataLen);
            const arr = chunksBySig.get(sig) || [];
            arr.push(payload);
            chunksBySig.set(sig, arr);
          }
        }
      }
    }
    offset += byteLen;
  }

  for (const [, parts] of chunksBySig) {
    const combined = Buffer.concat(parts);
    const tex = scanTexLanguageMarker(combined);
    if (tex) return tex;
  }

  // 2. Direct fallback scan on raw WMF bytes
  return scanTexLanguageMarker(wmf);
}

function scanTexLanguageMarker(buf: Buffer): string | null {
  const marker = Buffer.from('TeX Input Language\x00', 'ascii');
  const idx = buf.indexOf(marker);
  if (idx === -1) return null;
  const start = idx + marker.length;
  const end = buf.indexOf(0x00, start);
  const slice = end !== -1 ? buf.subarray(start, end) : buf.subarray(start);
  const rawTex = slice.toString('utf8').trim();
  if (!rawTex) return null;
  return normalizeMathTypeLatex(rawTex);
}

/**
 * Reads the "Equation Native" stream from an OLE2 Compound File Binary (`oleObject*.bin`)
 * and decodes MTEF v5 records for equations created without TeX translator comments.
 */
export function extractLatexFromOleMtefBuffer(oleBuf: Buffer): string | null {
  if (
    oleBuf.length < 512 ||
    oleBuf.readUInt32LE(0) !== 0xe011cfd0 ||
    oleBuf.readUInt32LE(4) !== 0xe11ab1a1
  ) {
    return null;
  }

  // Check if TeX Input Language happens to appear in OLE stream
  const directTex = scanTexLanguageMarker(oleBuf);
  if (directTex) return directTex;

  try {
    const sectorShift = oleBuf.readUInt16LE(30);
    const sectorSize = 1 << sectorShift;
    const miniSectorShift = oleBuf.readUInt16LE(32);
    const miniSectorSize = 1 << miniSectorShift;
    const firstDirSector = oleBuf.readUInt32LE(48);
    const miniStreamCutoff = oleBuf.readUInt32LE(56);
    const firstMiniFatSector = oleBuf.readInt32LE(60);

    const sectorOffset = (secId: number) => (secId + 1) * sectorSize;

    // Read FAT sectors from DIFAT in header (up to 109 FAT sectors — plenty for equation OLE files)
    const fat: number[] = [];
    for (let i = 0; i < 109; i++) {
      const fatSecId = oleBuf.readInt32LE(76 + i * 4);
      if (fatSecId < 0) break;
      const off = sectorOffset(fatSecId);
      if (off + sectorSize > oleBuf.length) break;
      for (let j = 0; j < sectorSize; j += 4) {
        fat.push(oleBuf.readInt32LE(off + j));
      }
    }

    const readChain = (startSec: number, maxSize?: number): Buffer => {
      const chunks: Buffer[] = [];
      let sec = startSec;
      let guard = 0;
      while (sec >= 0 && guard < 4096) {
        const off = sectorOffset(sec);
        if (off + sectorSize > oleBuf.length) break;
        chunks.push(oleBuf.subarray(off, off + sectorSize));
        sec = fat[sec] ?? -1;
        guard++;
      }
      const full = Buffer.concat(chunks);
      return maxSize !== undefined ? full.subarray(0, maxSize) : full;
    };

    const dirData = readChain(firstDirSector);
    let rootStartSec = -1;
    let rootSize = 0;
    let eqStartSec = -1;
    let eqSize = 0;

    for (let off = 0; off + 128 <= dirData.length; off += 128) {
      const nameBytes = dirData.readUInt16LE(off + 64);
      if (nameBytes < 2 || nameBytes > 64) continue;
      const name = dirData.subarray(off, off + nameBytes - 2).toString('utf16le');
      const objType = dirData[off + 66];
      const startSec = dirData.readInt32LE(off + 116);
      const streamSize = dirData.readUInt32LE(off + 120);
      if (objType === 5) {
        rootStartSec = startSec;
        rootSize = streamSize;
      } else if (name === 'Equation Native') {
        eqStartSec = startSec;
        eqSize = streamSize;
      }
    }

    if (eqStartSec < 0 || eqSize <= 28) return null;

    let eqStream: Buffer;
    if (eqSize < miniStreamCutoff && rootStartSec >= 0 && firstMiniFatSector >= 0) {
      const miniStream = readChain(rootStartSec, rootSize);
      const miniFatBuf = readChain(firstMiniFatSector);
      const miniFat: number[] = [];
      for (let j = 0; j + 4 <= miniFatBuf.length; j += 4) {
        miniFat.push(miniFatBuf.readInt32LE(j));
      }
      const chunks: Buffer[] = [];
      let mSec = eqStartSec;
      let guard = 0;
      while (mSec >= 0 && guard < 4096) {
        const mOff = mSec * miniSectorSize;
        if (mOff + miniSectorSize > miniStream.length) break;
        chunks.push(miniStream.subarray(mOff, mOff + miniSectorSize));
        mSec = miniFat[mSec] ?? -1;
        guard++;
      }
      eqStream = Buffer.concat(chunks).subarray(0, eqSize);
    } else {
      eqStream = readChain(eqStartSec, eqSize);
    }

    // EQNOLEFILEHDR is 28 bytes (cbHdr uint16 at offset 0, usually 0x001C = 28)
    const cbHdr = eqStream.readUInt16LE(0);
    if (cbHdr < 4 || cbHdr >= eqStream.length) return null;
    const mtef = eqStream.subarray(cbHdr);
    return decodeMtefV5ToLatex(mtef);
  } catch {
    return null;
  }
}

const UNICODE_MATH_MAP: Record<number, string> = {
  0x2212: '-',
  0x00d7: '\\times ',
  0x00f7: '\\div ',
  0x00b1: '\\pm ',
  0x2213: '\\mp ',
  0x2264: '\\le ',
  0x2265: '\\ge ',
  0x2260: '\\neq ',
  0x2248: '\\approx ',
  0x221e: '\\infty ',
  0x22c5: '\\cdot ',
  0x00b7: '\\cdot ',
  0x22EE: '\\vdots ',
  0x21d2: '\\Rightarrow ',
  0x21d4: '\\Leftrightarrow ',
  0x2192: '\\rightarrow ',
  0x2208: '\\in ',
  0x2209: '\\notin ',
  0x2282: '\\subset ',
  0x2286: '\\subseteq ',
  0x222a: '\\cup ',
  0x2229: '\\cap ',
  0x2205: '\\varnothing ',
  0x2220: '\\angle ',
  0x22a5: '\\perp ',
  0x2225: '\\parallel ',
  0x25b3: '\\triangle ',
  0x00b0: '^\\circ ',
  0x03c0: '\\pi ',
  0x03b1: '\\alpha ',
  0x03b2: '\\beta ',
  0x03b3: '\\gamma ',
  0x0394: '\\Delta ',
};

function decodeMtefV5ToLatex(mtef: Buffer): string | null {
  // MTEF v5 header: version(5), platform, product, prodVer, prodSubVer, appKey\0, eqOpts
  if (mtef.length < 8 || mtef[0] !== 5) return null;
  let pos = 5;
  // null-terminated application key (e.g. "DSMT7\0")
  const zero = mtef.indexOf(0x00, pos);
  if (zero === -1) return null;
  pos = zero + 1;
  if (pos >= mtef.length) return null;
  pos += 1; // equation options byte

  const readNudge = () => {
    if (pos + 2 > mtef.length) return;
    const dx = mtef[pos];
    const dy = mtef[pos + 1];
    pos += 2;
    if (dx === 128 && dy === 128) {
      pos += 4;
    }
  };

  const readUnsignedInt = (): number => {
    if (pos >= mtef.length) return 0;
    const b1 = mtef[pos++];
    if (b1 < 0xff) return b1;
    if (pos + 2 > mtef.length) return 0;
    const v = mtef.readUInt16LE(pos);
    pos += 2;
    return v;
  };

  const readNullStr = (): string => {
    const z = mtef.indexOf(0x00, pos);
    if (z === -1) {
      pos = mtef.length;
      return '';
    }
    const s = mtef.subarray(pos, z).toString('ascii');
    pos = z + 1;
    return s;
  };

  let unknownEncountered = false;

  const parseObjectList = (): string[] => {
    const items: string[] = [];
    while (pos < mtef.length) {
      const rawTag = mtef[pos++];
      if (rawTag === 0) break; // END
      const recType = rawTag & 0x0f;
      const opts = (rawTag & 0xf0) >> 4;

      if (recType >= 10 && recType <= 14) {
        // FULL / SUB / SUB2 / SYM / SUBSYM size records (no payload)
        continue;
      }
      if (recType === 9) {
        // SIZE
        if (pos < mtef.length) {
          const lsize = mtef[pos++];
          if (lsize === 101) pos += 2;
          else if (lsize === 100) pos += 3;
        }
        continue;
      }
      if (recType === 15) {
        // FONT_DEF: encDefIndex + null-terminated name
        readUnsignedInt();
        readNullStr();
        continue;
      }
      if (recType === 17) {
        // ENCODING_DEF: null-terminated name
        readNullStr();
        continue;
      }
      if (recType === 18) {
        // COLOR_DEF
        if (opts & 0x01) pos += 6;
        else pos += 6;
        if (opts & 0x04) readNullStr();
        continue;
      }
      if (recType === 8) {
        // FONT_STYLE_DEF
        pos += 2;
        continue;
      }

      if (recType === 1) {
        // LINE
        if (opts & 0x08) readNudge();
        if (opts & 0x04) pos += 2; // lineSpacing
        if (opts & 0x02) {
          // RULER record follows
          if (pos < mtef.length && (mtef[pos] & 0x0f) === 7) {
            pos++;
            const nStops = pos < mtef.length ? mtef[pos++] : 0;
            pos += nStops * 3;
          }
        }
        if (opts & 0x01) {
          // mtefOPT_LINE_NULL (empty slot!)
          items.push('');
        } else {
          const children = parseObjectList();
          items.push(children.join(''));
        }
        continue;
      }

      if (recType === 2) {
        // CHAR
        if (opts & 0x08) readNudge();
        readUnsignedInt(); // typeface (biased)
        let mtCode = 0;
        if (!(opts & 0x02)) {
          if (pos + 2 <= mtef.length) {
            mtCode = mtef.readUInt16LE(pos);
            pos += 2;
          }
        }
        if (opts & 0x04) {
          // 16-bit font position
          pos += 2;
        } else if (opts & 0x10) {
          // 8-bit font position
          pos += 1;
        }
        let chStr = '';
        if (UNICODE_MATH_MAP[mtCode]) {
          chStr = UNICODE_MATH_MAP[mtCode];
        } else if (mtCode === 0x007b) {
          chStr = '\\{';
        } else if (mtCode === 0x007d) {
          chStr = '\\}';
        } else if (mtCode >= 0x20 && mtCode < 0xd800) {
          chStr = String.fromCharCode(mtCode);
        }
        if (opts & 0x01) {
          // EMBELL list follows CHAR
          const embells = parseObjectList();
          for (const emb of embells) {
            chStr = `${emb}{${chStr}}`;
          }
        }
        items.push(chStr);
        continue;
      }

      if (recType === 6) {
        // EMBELL
        if (opts & 0x08) readNudge();
        const embType = pos < mtef.length ? mtef[pos++] : 0;
        if (embType === 8) items.push('\\vec');
        else if (embType === 11) items.push('\\widehat');
        else if (embType === 17) items.push('\\overline');
        else if (embType === 2) items.push('\\dot');
        else items.push('');
        continue;
      }

      if (recType === 3) {
        // TMPL (Template: fractions, roots, fences, scripts, sums...)
        if (opts & 0x08) readNudge();
        const selector = pos < mtef.length ? mtef[pos++] : 0;
        // variation: 1 or 2 bytes (if bit 0x80 set on first byte, 2 bytes)
        let variation = 0;
        if (pos < mtef.length) {
          const v1 = mtef[pos++];
          if (v1 & 0x80) {
            const v2 = pos < mtef.length ? mtef[pos++] : 0;
            variation = (v1 & 0x7f) | (v2 << 8);
          } else {
            variation = v1;
          }
        }
        if (pos < mtef.length) pos++; // template-specific options

        const subObjs = parseObjectList();
        const s0 = subObjs[0] ?? '';
        const s1 = subObjs[1] ?? '';
        const s2 = subObjs[2] ?? '';

        if (selector === 11) {
          // tmFRACT
          items.push(`\\dfrac{${s0}}{${s1}}`);
        } else if (selector === 10) {
          // tmROOT: variation 0 = sqrt, 1 = nth root (slot 0 = radicand, slot 1 = degree)
          if (variation === 1 && s1) items.push(`\\sqrt[${s1}]{${s0}}`);
          else items.push(`\\sqrt{${s0}}`);
        } else if (selector === 27) {
          // tmSUB
          items.push(`_{${s0}}`);
        } else if (selector === 28) {
          // tmSUP
          items.push(`^{${s0}}`);
        } else if (selector === 29) {
          // tmSUBSUP (slot 0 = sub, slot 1 = sup)
          items.push(`_{${s0}}^{${s1}}`);
        } else if (selector === 1) {
          // tmPAREN
          items.push(`\\left(${s0}\\right)`);
        } else if (selector === 2) {
          // tmBRACE
          if (variation === 0x0001) items.push(`\\left\\{${s0}\\right.`);
          else items.push(`\\left\\{${s0}\\right\\}`);
        } else if (selector === 3) {
          // tmBRACK
          items.push(`\\left[${s0}\\right]`);
        } else if (selector === 4) {
          // tmBAR
          items.push(`\\left|${s0}\\right|`);
        } else if (selector === 0) {
          // tmANGLE
          items.push(`\\widehat{${s0}}`);
        } else if (selector === 13 || selector === 24) {
          // tmOBAR / overbar
          items.push(`\\overline{${s0}}`);
        } else if (selector === 31 || selector === 33) {
          // tmVEC / arrow
          items.push(`\\overrightarrow{${s0}}`);
        } else if (selector === 32 || selector === 36) {
          // tmHAT / arc
          items.push(`\\widehat{${s0}}`);
        } else if (selector === 21) {
          // tmSUM
          items.push(`\\sum_{${s1}}^{${s2}}{${s0}}`);
        } else if (selector === 15) {
          // tmINTEG
          items.push(`\\int_{${s1}}^{${s2}}{${s0}}`);
        } else {
          unknownEncountered = true;
          items.push(subObjs.filter(Boolean).join(' '));
        }
        continue;
      }

      if (recType === 4) {
        // PILE (multi-line stack / system of equations)
        if (opts & 0x08) readNudge();
        pos += 2; // halign, valign
        if (opts & 0x02) {
          if (pos < mtef.length && (mtef[pos] & 0x0f) === 7) {
            pos++;
            const nStops = pos < mtef.length ? mtef[pos++] : 0;
            pos += nStops * 3;
          }
        }
        const rows = parseObjectList();
        items.push(`\\begin{array}{l}${rows.join(' \\\\ ')}\\end{array}`);
        continue;
      }

      if (recType === 5) {
        // MATRIX
        if (opts & 0x08) readNudge();
        pos += 3; // valign, h_just, v_just
        const rows = pos < mtef.length ? mtef[pos++] : 1;
        const cols = pos < mtef.length ? mtef[pos++] : 1;
        pos += Math.ceil((rows + 1) / 4) + Math.ceil((cols + 1) / 4);
        const cells = parseObjectList();
        const matrixRows: string[] = [];
        for (let r = 0; r < rows; r++) {
          matrixRows.push(cells.slice(r * cols, (r + 1) * cols).join(' & '));
        }
        items.push(`\\begin{matrix}${matrixRows.join(' \\\\ ')}\\end{matrix}`);
        continue;
      }

      // Unhandled record type -> bail cleanly without corrupting
      unknownEncountered = true;
      break;
    }
    return items;
  };

  const out = parseObjectList().join('').trim();
  if (!out || unknownEncountered) return null;
  return normalizeMathTypeLatex(out);
}

/**
 * Pure-TS lightweight WMF vector/text-to-SVG converter so legacy .wmf figures/formulas
 * can still be previewed in modern browsers when no PNG/LaTeX representation exists.
 */
export function convertWmfToSvg(wmf: Buffer): Buffer | null {
  try {
    let offset = 0;
    let bboxLeft = 0;
    let bboxTop = 0;
    let bboxRight = 1000;
    let bboxBottom = 400;

    if (wmf.length >= 22 && wmf.readUInt32LE(0) === 0x9ac6cdd7) {
      bboxLeft = wmf.readInt16LE(6);
      bboxTop = wmf.readInt16LE(8);
      bboxRight = wmf.readInt16LE(10);
      bboxBottom = wmf.readInt16LE(12);
      offset = 22;
    }
    if (offset + 18 > wmf.length) return null;
    const headerWords = wmf.readUInt16LE(offset + 2);
    offset += Math.max(18, headerWords * 2);

    let winOrgX = bboxLeft;
    let winOrgY = bboxTop;
    let winExtX = bboxRight - bboxLeft || 1000;
    let winExtY = bboxBottom - bboxTop || 400;
    let curX = 0;
    let curY = 0;

    const svgElements: string[] = [];
    let strokeColor = '#111827';
    let strokeWidth = 1.5;

    interface GdiObj {
      kind: 'pen' | 'brush' | 'font' | 'other';
      color?: string;
      width?: number;
      fontSize?: number;
    }
    const objects: (GdiObj | null)[] = [];
    let currentFontSize = 24;

    const addGdiObj = (obj: GdiObj) => {
      const emptyIdx = objects.findIndex((o) => o === null);
      if (emptyIdx !== -1) objects[emptyIdx] = obj;
      else objects.push(obj);
    };

    const escapeXml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    while (offset + 6 <= wmf.length) {
      const sizeWords = wmf.readUInt32LE(offset);
      const func = wmf.readUInt16LE(offset + 4);
      const byteLen = sizeWords * 2;
      if (sizeWords < 3 || offset + byteLen > wmf.length) break;
      if (func === 0x0000) break;

      const p = offset + 6;
      if (func === 0x020b && byteLen >= 10) {
        // META_SETWINDOWORG (y, x)
        winOrgY = wmf.readInt16LE(p);
        winOrgX = wmf.readInt16LE(p + 2);
      } else if (func === 0x020c && byteLen >= 10) {
        // META_SETWINDOWEXT (y, x)
        winExtY = wmf.readInt16LE(p) || winExtY;
        winExtX = wmf.readInt16LE(p + 2) || winExtX;
      } else if (func === 0x02fa && byteLen >= 16) {
        // META_CREATEPENINDIRECT
        const style = wmf.readUInt16LE(p);
        const w = Math.max(1, wmf.readInt16LE(p + 2));
        const r = wmf[p + 6];
        const g = wmf[p + 7];
        const b = wmf[p + 8];
        addGdiObj({
          kind: 'pen',
          color: style === 5 ? 'none' : `rgb(${r},${g},${b})`,
          width: w,
        });
      } else if (func === 0x02fc && byteLen >= 14) {
        addGdiObj({ kind: 'brush' });
      } else if (func === 0x02fb && byteLen >= 24) {
        const h = Math.abs(wmf.readInt16LE(p)) || 24;
        addGdiObj({ kind: 'font', fontSize: h });
      } else if (func === 0x012d && byteLen >= 8) {
        // META_SELECTOBJECT
        const idx = wmf.readUInt16LE(p);
        const obj = objects[idx];
        if (obj?.kind === 'pen') {
          strokeColor = obj.color || '#111827';
          strokeWidth = obj.width || 1.5;
        } else if (obj?.kind === 'font' && obj.fontSize) {
          currentFontSize = obj.fontSize;
        }
      } else if (func === 0x01f0 && byteLen >= 8) {
        // META_DELETEOBJECT
        const idx = wmf.readUInt16LE(p);
        if (idx < objects.length) objects[idx] = null;
      } else if (func === 0x0214 && byteLen >= 10) {
        // META_MOVETO (y, x)
        curY = wmf.readInt16LE(p);
        curX = wmf.readInt16LE(p + 2);
      } else if (func === 0x0213 && byteLen >= 10) {
        // META_LINETO (y, x)
        const ny = wmf.readInt16LE(p);
        const nx = wmf.readInt16LE(p + 2);
        svgElements.push(
          `<line x1="${curX}" y1="${curY}" x2="${nx}" y2="${ny}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />`
        );
        curX = nx;
        curY = ny;
      } else if ((func === 0x0325 || func === 0x0324) && byteLen >= 10) {
        // META_POLYLINE (0x0325) or META_POLYGON (0x0324)
        const count = wmf.readUInt16LE(p);
        const pts: string[] = [];
        for (let i = 0; i < count && p + 2 + i * 4 + 4 <= offset + byteLen; i++) {
          const px = wmf.readInt16LE(p + 2 + i * 4);
          const py = wmf.readInt16LE(p + 2 + i * 4 + 2);
          pts.push(`${px},${py}`);
        }
        if (pts.length > 1) {
          const tag = func === 0x0324 ? 'polygon' : 'polyline';
          svgElements.push(
            `<${tag} points="${pts.join(' ')}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" />`
          );
        }
      } else if (func === 0x0a32 && byteLen >= 14) {
        // META_EXTTEXTOUT: y(int16), x(int16), len(int16), fwOpts(uint16), [rect 8 bytes if fwOpts & 0x06], string
        const ty = wmf.readInt16LE(p);
        const tx = wmf.readInt16LE(p + 2);
        const sLen = wmf.readInt16LE(p + 4);
        const fwOpts = wmf.readUInt16LE(p + 6);
        let strOff = p + 8 + (fwOpts & 0x0006 ? 8 : 0);
        if (sLen > 0 && strOff + sLen <= offset + byteLen) {
          const txt = wmf.subarray(strOff, strOff + sLen).toString('latin1').replace(/\x00/g, '');
          if (txt.trim()) {
            svgElements.push(
              `<text x="${tx}" y="${ty}" font-family="Times New Roman, serif" font-size="${currentFontSize}" fill="#111827">${escapeXml(txt)}</text>`
            );
          }
        }
      }
      offset += byteLen;
    }

    if (svgElements.length === 0) return null;
    const vbW = Math.abs(winExtX) || 400;
    const vbH = Math.abs(winExtY) || 160;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${winOrgX} ${winOrgY} ${vbW} ${vbH}" width="${Math.min(600, Math.max(48, Math.round(vbW / 8)))}" height="${Math.min(300, Math.max(24, Math.round(vbH / 8)))}">${svgElements.join('')}</svg>`;
    return Buffer.from(svg, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Extracts validated LaTeX (or SVG fallback + needsReview marker) from a MathType OLE/WMF pair.
 * Never guesses or halluncinates formula text.
 */
export function extractMathFromOleAndWmf(params: {
  wmfBuffer?: Buffer | null;
  oleBuffer?: Buffer | null;
}): ExtractedMathResult {
  // 1. Prefer exact TeX Input Language embedded by MathType inside the WMF comment
  if (params.wmfBuffer) {
    const tex = extractTexFromWmfBuffer(params.wmfBuffer);
    if (tex && validateKatexLatex(tex)) {
      return {
        latex: tex,
        isValidKatex: true,
        svgFallback: null,
        needsReview: false,
        sourceKind: 'wmf_tex_comment',
      };
    }
  }

  // 2. Fallback to OLE2 "Equation Native" MTEF v5 bytecode decoding
  if (params.oleBuffer) {
    const mtefLatex = extractLatexFromOleMtefBuffer(params.oleBuffer);
    if (mtefLatex && validateKatexLatex(mtefLatex)) {
      return {
        latex: mtefLatex,
        isValidKatex: true,
        svgFallback: null,
        needsReview: false,
        sourceKind: 'ole_mtef',
      };
    }
  }

  // 3. Fallback to vector WMF-to-SVG rendering + flag needsReview so teacher can verify
  const svgFallback = params.wmfBuffer ? convertWmfToSvg(params.wmfBuffer) : null;
  return {
    latex: null,
    isValidKatex: false,
    svgFallback,
    needsReview: true,
    sourceKind: svgFallback ? 'wmf_svg_fallback' : 'unreadable',
  };
}
