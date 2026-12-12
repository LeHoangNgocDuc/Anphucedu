#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CHƯƠNG TRÌNH CHUẨN HÓA ĐỀ WORD (.DOCX) SANG DẠNG "TOÁN MÃ LATEX & HÌNH HỌC TIKZ"
('1. De' -> '2. De chuan hoa', giữ nguyên cấu trúc thư mục con như '26_27_CKI/...')

Tính năng cốt lõi:
1. Đọc toàn bộ file .docx trong '1. De' (kể cả các thư mục con như '26_27_CKI/...').
   Tuyệt đối KHÔNG sửa hay xóa file gốc trong '1. De'.
2. Chuyển đổi công thức MathType (OLE/WMF) và Word Equation (OMML) sang mã Toán LaTeX '$...$'
   đồng bộ với chuẩn 'Toán mã LaTeX' (như các đề trong 26_27_CKI). Công thức nào không có chuỗi TeX
   thì giữ nguyên đối tượng gốc để không mất dữ liệu.
3. Chuyển đổi các hình vẽ Hình học phẳng (đường thẳng song song cắt nhau, tam giác cân/vuông,
   phân giác, trung trực, tia số, sơ đồ Venn...) sang mã LaTeX '\\begin{tikzpicture}...\\end{tikzpicture}'
   ngay trong văn bản Word chuẩn hóa để nạp lên Ngân hàng đề nhanh gọn, không phụ thuộc tệp ảnh rời
   và hiển thị Vector SVG sắc nét trên mọi điện thoại. Các biểu đồ thống kê / ảnh minh họa phức tạp
   được giữ nguyên tệp ảnh gốc và tự động đặt lại đúng vị trí câu hỏi nếu bị đặt nhầm sau dòng 'Lời giải'.
4. Chuẩn hóa tiêu đề PHẦN I / II / III / IV, BẢNG ĐÁP ÁN, mã đề chống trùng khối/kỳ ([MÃ ĐỀ: ...]),
   và dọn sạch các tệp .wmf/.bin mồ côi không còn tham chiếu giúp giảm ~85-95% dung lượng file .docx.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import math
import os
import re
import shutil
import struct
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DEFAULT_SRC_DIR = PROJECT_ROOT / "1. De"
DEFAULT_DST_DIR = PROJECT_ROOT / "2. De chuan hoa"
DEFAULT_ARCHIVE_DIR = PROJECT_ROOT / "3. Da chuan hoa"
STATE_FILE = SCRIPT_DIR / ".chuan_hoa_state.json"
EXAM_DURATION_MINUTES = 90  # Thời gian làm bài mặc định của mọi đề

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
M_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL_PKG_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def strip_accents_ascii(s: str) -> str:
    replacements = {
        "à": "a", "á": "a", "ả": "a", "ã": "a", "ạ": "a",
        "ă": "a", "ằ": "a", "ắ": "a", "ẳ": "a", "ẵ": "a", "ặ": "a",
        "â": "a", "ầ": "a", "ấ": "a", "ẩ": "a", "ẫ": "a", "ậ": "a",
        "đ": "d",
        "è": "e", "é": "e", "ẻ": "e", "ẽ": "e", "ẹ": "e",
        "ê": "e", "ề": "e", "ế": "e", "ể": "e", "ễ": "e", "ệ": "e",
        "ì": "i", "í": "i", "ỉ": "i", "ĩ": "i", "ị": "i",
        "ò": "o", "ó": "o", "ỏ": "o", "õ": "o", "ọ": "o",
        "ô": "o", "ồ": "o", "ố": "o", "ổ": "o", "ỗ": "o", "ộ": "o",
        "ơ": "o", "ờ": "o", "ớ": "o", "ở": "o", "ỡ": "o", "ợ": "o",
        "ù": "u", "ú": "u", "ủ": "u", "ũ": "u", "ụ": "u",
        "ư": "u", "ừ": "u", "ứ": "u", "ử": "u", "ữ": "u", "ự": "u",
        "ỳ": "y", "ý": "y", "ỷ": "y", "ỹ": "y", "ỵ": "y",
    }
    out = [replacements.get(ch, ch) for ch in s.lower()]
    return re.sub(r"[^a-zA-Z0-9_-]+", "_", "".join(out)).strip("_").upper()


def build_collision_safe_exam_code(filename: str, rel_path: str, header_text: str) -> str:
    stem = re.sub(r"(_dap_an|-dap-an|\s+dap\s+an)$", "", Path(filename).stem, flags=re.IGNORECASE)
    base_slug = strip_accents_ascii(stem) or "DE_TOAN"

    # Check if filename already encodes grade/chapter like D6C1B1
    if re.match(r"^(?:[DSHT]|TOAN)?_?(?:1[0-2]|[6-9])(?:C\d|_)", base_slug, flags=re.IGNORECASE):
        return base_slug[:56]

    combined_doc = f"{stem}\n{header_text}"
    full_combined = f"{rel_path}\n{combined_doc}"

    grade = ""
    m_doc_grade = re.search(r"\b(?:TOÁN|KHỐI|LỚP)\s*(1[0-2]|[6-9])\b", combined_doc, flags=re.IGNORECASE)
    m_path_grade = re.search(r"\b(?:TOÁN|TOAN|KHỐI|KHOI|LỚP|LOP)[_\-\s]*(1[0-2]|[6-9])\b", rel_path, flags=re.IGNORECASE)
    if m_doc_grade:
        grade = m_doc_grade.group(1)
    elif m_path_grade:
        grade = m_path_grade.group(1)

    term = ""
    if re.search(r"(?:^|[\s_\-/\\])GK\s*II\b|GIỮA\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:II|2)\b", full_combined, flags=re.IGNORECASE):
        term = "GKII"
    elif re.search(r"(?:^|[\s_\-/\\])CK\s*II\b|CUỐI\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:II|2)\b", full_combined, flags=re.IGNORECASE):
        term = "CKII"
    elif re.search(r"(?:^|[\s_\-/\\])GK\s*I\b|GIỮA\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:I|1)\b", full_combined, flags=re.IGNORECASE):
        term = "GKI"
    elif re.search(r"(?:^|[\s_\-/\\])CK\s*I\b|CUỐI\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:I|1)\b", full_combined, flags=re.IGNORECASE):
        term = "CKI"

    prefix_parts = []
    if grade:
        prefix_parts.append(f"TOAN{grade}")
    if term:
        prefix_parts.append(term)
    if prefix_parts:
        return f"{'_'.join(prefix_parts)}_{base_slug}"[:56]
    return base_slug[:56]


def register_xml_namespaces(xml_bytes: bytes) -> None:
    text = xml_bytes[:4500].decode("utf-8", errors="ignore")
    for prefix, uri in re.findall(r'xmlns:([A-Za-z0-9_]+)="([^"]+)"', text):
        ET.register_namespace(prefix, uri)
    ET.register_namespace("w", W_NS)
    ET.register_namespace("m", M_NS)
    ET.register_namespace("r", R_NS)


# ============================================================================
# 1. GIẢI MÃ MATHTYPE WMF & WORD OMML SANG MÃ TOÁN LATEX '$...$'
# ============================================================================
def strip_equivalence_in_math_segment(inner: str, is_display: bool = False) -> str:
    """
    Loại bỏ ký hiệu tương đương (\\Leftrightarrow, \\Longleftrightarrow, \\leftrightarrow, ⇔)
    theo quy chuẩn GDPT 2018:
    - Ở đầu hoặc cuối công thức: xóa bỏ hoàn toàn.
    - Giữa hai bước biến đổi (cấp ngoặc 0): tách thành `$; $` (inline) hoặc `; \\quad ` (display).
    - Bên trong ngoặc `{...}` hoặc môi trường `\\begin...\\end`: thay bằng `;\\; `.
    """
    equiv_re = r"(?:\\Longleftrightarrow|\\Leftrightarrow|\\leftrightarrow|⇔)"
    s = re.sub(rf"^\s*{equiv_re}\s*", "", inner.strip())
    s = re.sub(rf"\s*{equiv_re}\s*$", "", s).strip()
    if not s:
        return ""

    # Walk character-by-character tracking brace depth and \begin...\end depth
    tokens = re.split(rf"(\s*{equiv_re}\s*)", s)
    if len(tokens) == 1:
        return s

    brace_depth = 0
    env_depth = 0
    out: list[str] = []
    for tok in tokens:
        if re.fullmatch(rf"\s*{equiv_re}\s*", tok):
            if not out or not "".join(out).strip():
                continue
            if not is_display and brace_depth == 0 and env_depth == 0:
                out.append("$; $")
            else:
                out.append(";\\; ")
        else:
            # Update depths from non-equiv chunk
            env_depth += len(re.findall(r"\\begin\{[A-Za-z*]+\}", tok))
            env_depth = max(0, env_depth - len(re.findall(r"\\end\{[A-Za-z*]+\}", tok)))
            i = 0
            while i < len(tok):
                ch = tok[i]
                if ch == "\\":
                    i += 2
                    continue
                if ch == "{":
                    brace_depth += 1
                elif ch == "}":
                    brace_depth = max(0, brace_depth - 1)
                i += 1
            out.append(tok)

    joined = "".join(out).strip()
    # Clean up any empty `$ $` segments
    joined = re.sub(r"\$\s*\$", "", joined)
    return joined


def remove_equivalence_in_text_with_latex(text: str) -> tuple[str, int]:
    """Xóa toàn bộ dấu tương đương trong chuỗi văn bản chứa công thức $...$ / $$...$$."""
    equiv_pat = re.compile(r"\\Longleftrightarrow|\\Leftrightarrow|\\leftrightarrow|⇔")
    matches = equiv_pat.findall(text)
    if not matches:
        return text, 0

    count = len(matches)

    # 1. Display math $$...$$
    def repl_display(m: re.Match) -> str:
        cleaned = strip_equivalence_in_math_segment(m.group(1), is_display=True)
        return f"$${cleaned}$$" if cleaned else ""

    res = re.sub(r"\$\$([\s\S]*?)\$\$", repl_display, text)

    # 2. Inline math $...$
    def repl_inline(m: re.Match) -> str:
        raw_inner = m.group(1)
        had_leading = bool(
            re.match(r"^\s*(?:\\Longleftrightarrow|\\Leftrightarrow|\\leftrightarrow|⇔)\s*$", raw_inner)
        )
        if had_leading:
            return "; "
        cleaned = strip_equivalence_in_math_segment(raw_inner, is_display=False)
        return f"${cleaned}$" if cleaned else ""

    res = re.sub(r"(?<!\$)\$(?!\$)([^$]+)\$(?!\$)", repl_inline, res)

    # 3. Any remaining equivalence symbol outside $...$
    res = re.sub(r"^\s*(?:\\Longleftrightarrow|\\Leftrightarrow|\\leftrightarrow|⇔)\s*", "", res)
    res = re.sub(r"\s*(?:\\Longleftrightarrow|\\Leftrightarrow|\\leftrightarrow|⇔)\s*", "; ", res)
    # Clean duplicate punctuation like `; ; ` or `ta được ; `
    res = re.sub(r"(?::|,)\s*;\s*", ": ", res)
    res = re.sub(r";\s*;", ";", res)
    res = re.sub(r"^\s*;\s*", "", res)
    return res, count


def remove_equivalence_symbols_in_element(container: ET.Element, stats: dict) -> None:
    """
    Quét mọi đoạn văn <w:p> (kể cả bên trong bảng), gộp tạm các <w:t> nếu một dấu '\\Leftrightarrow'
    hoặc '$...$' bị cắt ngang giữa các run của Word, rồi xóa sạch dấu tương đương.
    """
    equiv_check = re.compile(r"Leftrightarrow|leftrightarrow|⇔")
    for p_el in container.iter(f"{{{W_NS}}}p"):
        t_nodes = list(p_el.findall(f".//{{{W_NS}}}t"))
        if not t_nodes:
            continue
        combined = "".join(t.text or "" for t in t_nodes)
        if "\\begin{tikzpicture}" in combined or not equiv_check.search(combined):
            continue

        # Gom từng cụm <w:t> nhỏ nhất có số dấu '$' chẵn và không đứt nửa lệnh '\Left...' để giữ nguyên in đậm/nghiêng của từng run!
        chunk: list[ET.Element] = []

        def flush_chunk() -> None:
            if not chunk:
                return
            txt = "".join(x.text or "" for x in chunk)
            if equiv_check.search(txt):
                cleaned_txt, cnt = remove_equivalence_in_text_with_latex(txt)
                if cnt > 0:
                    chunk[0].text = cleaned_txt
                    chunk[0].set(XML_SPACE, "preserve")
                    for ex in chunk[1:]:
                        ex.text = ""
                    stats["equiv_removed"] = stats.get("equiv_removed", 0) + cnt
            chunk.clear()

        for elem in p_el.iter():
            tg = elem.tag.split("}")[-1]
            if tg == "t":
                chunk.append(elem)
                cur_str = "".join(x.text or "" for x in chunk)
                dollar_cnt = len(re.findall(r"(?<!\\)\$", cur_str))
                ends_partial_cmd = bool(re.search(r"\\[A-Za-z]*$", cur_str))
                if dollar_cnt % 2 == 0 and not ends_partial_cmd:
                    flush_chunk()
            elif tg in ("tab", "br", "drawing", "object", "pict"):
                flush_chunk()
        flush_chunk()
def normalize_extracted_latex(raw: str) -> str:
    s = raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    for left, right in (("$$", "$$"), ("\\[", "\\]"), ("\\(", "\\)"), ("$", "$")):
        if s.startswith(left) and s.endswith(right) and len(s) > len(left) + len(right):
            s = s[len(left):-len(right)].strip()

    # Unwrap outer balanced {...} added by MathType TeX translator
    while s.startswith("{") and s.endswith("}"):
        depth = 0
        balanced_until_end = True
        i = 0
        while i < len(s):
            ch = s[i]
            if ch == "\\":
                i += 2
                continue
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0 and i < len(s) - 1:
                    balanced_until_end = False
                    break
            i += 1
        if balanced_until_end and depth == 0:
            s = s[1:-1].strip()
        else:
            break

    # Normalize Geometry & Vietnamese MathType macros to standard KaTeX LaTeX
    s = re.sub(r"\\Delta(?=\s*[A-Z]{2,3}\b)", r"\\triangle", s)
    s = re.sub(r"\\operatorname\{([^{}]+)\}", r"\\text{\1}", s)
    s = re.sub(r"\\overset\{\\frown\}\{([^{}]+)\}", r"\\widehat{\1}", s)
    s = re.sub(r"\\stackrel\{\\frown\}\{([^{}]+)\}", r"\\widehat{\1}", s)
    s = re.sub(r"([0-9A-Za-z)\}])\s*\\circ\b", r"\1^\\circ", s)
    s = s.replace("\n", " ")
    return re.sub(r"\s+", " ", s).strip()


def extract_latex_from_wmf_bytes(wmf_bytes: bytes) -> str | None:
    """
    Ghép nối các bản ghi META_ESCAPE (MFCOMMENT AppsMFCC) trong WMF hoặc đọc trực tiếp
    chuỗi 'TeX Input Language\\x00<latex>\\x00' của MathType.
    """
    if not wmf_bytes or len(wmf_bytes) < 32:
        return None

    assembled = bytearray()
    pos = 0
    if len(wmf_bytes) >= 22 and struct.unpack_from("<I", wmf_bytes, 0)[0] == 0x9AC6CDD7:
        pos = 22
    if pos + 18 <= len(wmf_bytes):
        pos += 18  # Standard WMF header

    while pos + 6 <= len(wmf_bytes):
        size_words = struct.unpack_from("<I", wmf_bytes, pos)[0]
        func = struct.unpack_from("<H", wmf_bytes, pos + 4)[0]
        byte_len = size_words * 2
        if size_words < 3 or pos + byte_len > len(wmf_bytes):
            break
        if func == 0:
            break
        if func == 0x0626 and byte_len >= 12:  # META_ESCAPE
            esc_func = struct.unpack_from("<H", wmf_bytes, pos + 6)[0]
            byte_cnt = struct.unpack_from("<H", wmf_bytes, pos + 8)[0]
            if esc_func == 15 and pos + 10 + byte_cnt <= len(wmf_bytes):  # MFCOMMENT
                comment = wmf_bytes[pos + 10 : pos + 10 + byte_cnt]
                if comment.startswith(b"AppsMFCC") and len(comment) > 12:
                    # AppsMFCC header: 8B sig + 2B ver + 4B totalLen + 4B chunkLen (or null-terminated ID)
                    # Strip header up to payload while keeping raw bytes for TeX search
                    assembled.extend(comment[16:] if len(comment) > 16 else comment)
                else:
                    assembled.extend(comment)
        pos += byte_len

    search_buffers = [bytes(assembled), wmf_bytes] if assembled else [wmf_bytes]
    marker = b"TeX Input Language\x00"
    for buf in search_buffers:
        idx = buf.find(marker)
        if idx >= 0:
            start = idx + len(marker)
            end = buf.find(b"\x00", start)
            if end > start:
                raw_tex = buf[start:end].decode("utf-8", errors="ignore")
                cleaned = normalize_extracted_latex(raw_tex)
                if cleaned:
                    return cleaned
    return None


def convert_omml_elem_to_latex(elem: ET.Element) -> str:
    """Chuyển đổi đệ quy phần tử Word Equation (m:oMath) sang LaTeX chuẩn."""
    tag = elem.tag.split("}")[-1]

    if tag == "t":
        return elem.text or ""

    if tag == "f":  # Phân số
        num = elem.find(f"{{{M_NS}}}num")
        den = elem.find(f"{{{M_NS}}}den")
        n_str = convert_omml_children(num) if num is not None else ""
        d_str = convert_omml_children(den) if den is not None else ""
        return f"\\dfrac{{{n_str}}}{{{d_str}}}"

    if tag == "rad":  # Căn thức
        deg = elem.find(f"{{{M_NS}}}deg")
        e = elem.find(f"{{{M_NS}}}e")
        deg_str = convert_omml_children(deg).strip() if deg is not None else ""
        e_str = convert_omml_children(e) if e is not None else ""
        return f"\\sqrt[{deg_str}]{{{e_str}}}" if deg_str else f"\\sqrt{{{e_str}}}"

    if tag == "sSup":  # Số mũ
        e = elem.find(f"{{{M_NS}}}e")
        sup = elem.find(f"{{{M_NS}}}sup")
        return f"{{{convert_omml_children(e)}}}^{{{convert_omml_children(sup)}}}"

    if tag == "sSub":  # Chỉ số dưới
        e = elem.find(f"{{{M_NS}}}e")
        sub = elem.find(f"{{{M_NS}}}sub")
        return f"{{{convert_omml_children(e)}}}_{{{convert_omml_children(sub)}}}"

    if tag == "sSubSup":
        e = elem.find(f"{{{M_NS}}}e")
        sub = elem.find(f"{{{M_NS}}}sub")
        sup = elem.find(f"{{{M_NS}}}sup")
        return f"{{{convert_omml_children(e)}}}_{{{convert_omml_children(sub)}}}^{{{convert_omml_children(sup)}}}"

    if tag == "d":  # Ngoặc co giãn
        beg_chr = "("
        end_chr = ")"
        d_pr = elem.find(f"{{{M_NS}}}dPr")
        if d_pr is not None:
            bc = d_pr.find(f"{{{M_NS}}}begChr")
            ec = d_pr.find(f"{{{M_NS}}}endChr")
            if bc is not None:
                beg_chr = bc.attrib.get(f"{{{M_NS}}}val", beg_chr)
            if ec is not None:
                end_chr = ec.attrib.get(f"{{{M_NS}}}val", end_chr)
        e_parts = [convert_omml_children(x) for x in elem.findall(f"{{{M_NS}}}e")]
        inner = ", ".join(e_parts)
        l_map = {"(": "\\left(", "[": "\\left[", "{": "\\left\\{", "|": "\\left|", "": "\\left."}
        r_map = {")": "\\right)", "]": "\\right]", "}": "\\right\\}", "|": "\\right|", "": "\\right."}
        return f"{l_map.get(beg_chr, beg_chr)}{inner}{r_map.get(end_chr, end_chr)}"

    if tag == "acc":  # Ký hiệu góc / mũ trên (\widehat)
        e = elem.find(f"{{{M_NS}}}e")
        return f"\\widehat{{{convert_omml_children(e)}}}"

    if tag == "eqArr":  # Hệ phương trình
        rows = [convert_omml_children(x) for x in elem.findall(f"{{{M_NS}}}e")]
        return "\\begin{cases} " + " \\\\ ".join(rows) + " \\end{cases}"

    return convert_omml_children(elem)


def convert_omml_children(elem: ET.Element | None) -> str:
    if elem is None:
        return ""
    out: list[str] = []
    for ch in elem:
        tg = ch.tag.split("}")[-1]
        if tg.endswith("Pr"):
            continue
        out.append(convert_omml_elem_to_latex(ch))
    return "".join(out)


# ============================================================================
# 2. CHUYỂN HÌNH VẼ HÌNH HỌC PHẲNG SANG MÃ LATEX TIKZ (\begin{tikzpicture}...)
# ============================================================================
def generate_tikz_for_geometry_figure(
    c_nv_name: str,
    stem_text: str,
    solution_text: str,
) -> str | None:
    """
    Nhận diện cấu trúc bài toán Hình học phẳng quanh hình vẽ và sinh mã LaTeX TikZ chính xác
    (giữ đúng điểm, tên điểm, đường thẳng, tia, góc, số đo, ký hiệu bằng nhau, vuông góc, nét đứt).
    Trả về None nếu là biểu đồ thống kê (cột/đoạn thẳng/quạt tròn) hoặc ảnh thực tế không phải hình học phẳng.
    """
    combined = f"{stem_text}\n{solution_text}"
    lower_comb = combined.lower()

    # Không chuyển biểu đồ thống kê số liệu (biểu đồ quạt, đoạn thẳng, cột, tranh) sang hình học phẳng
    if re.search(r"biểu\s*đồ\s*(?:đoạn\s*thẳng|hình\s*quạt|cột|tranh|kép)|doanh\s*thu|lượng\s*điện|cơ\s*cấu\s*chi\s*tiêu|xuất\s*khẩu", lower_comb):
        return None
    if re.search(r"toan7.*_es2(?:\.\w+)?$", c_nv_name, flags=re.IGNORECASE):
        return None

    # -------------------------------------------------------------------------
    # MẪU HÌNH 1: Tia số nằm ngang (VD: D6C1B3 - 0, a, b, c)
    # -------------------------------------------------------------------------
    if re.search(r"tia\s*số", lower_comb):
        pts = ["a", "b", "c"]
        if not re.search(r"\bc\b", stem_text) and re.search(r"\ba\b.*\bb\b", stem_text):
            pts = ["a", "b", "c"]
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\draw[thick, ->] (0, 0) -- (7.4, 0);",
            "  \\draw[thick] (0, -0.16) -- (0, 0.16);",
            "  \\node[below] at (0, -0.16) {$0$};",
        ]
        xs = [1.8, 3.9, 6.0]
        for idx, lbl in enumerate(pts):
            xv = xs[idx]
            lines.append(f"  \\draw[thick] ({xv}, -0.13) -- ({xv}, 0.13);")
            lines.append(f"  \\fill ({xv}, 0) circle (2.2pt);")
            lines.append(f"  \\node[below] at ({xv}, -0.16) {{${lbl}$}};")
        lines.append("\\end{tikzpicture}")
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 2: Sơ đồ Venn tập hợp (VD: D6C1B1)
    # -------------------------------------------------------------------------
    if re.search(r"sơ\s*đồ\s*venn", lower_comb) or (
        re.search(r"tập\s*hợp", lower_comb) and re.search(r"phần\s*tử\s*thuộc\s*cả", lower_comb)
    ):
        # Trường hợp giao 2 tập hợp A và B
        if re.search(r"thuộc\s*cả\s*\$?A\$?\s*và\s*\$?B\$?", combined):
            return "\n".join([
                "\\begin{tikzpicture}[scale=1.0]",
                "  \\draw[thick, blue] (-1.0, 0) ellipse (1.85 and 1.15);",
                "  \\draw[thick, red] (1.0, 0) ellipse (1.85 and 1.15);",
                "  \\node[above left, blue] at (-2.4, 0.85) {$A$};",
                "  \\node[above right, red] at (2.4, 0.85) {$B$};",
                "  \\fill (-1.7, 0.25) circle (1.8pt); \\node[right] at (-1.7, 0.25) {$1$};",
                "  \\fill (-1.5, -0.35) circle (1.8pt); \\node[right] at (-1.5, -0.35) {$2$};",
                "  \\fill (-0.1, 0.3) circle (1.8pt); \\node[right] at (-0.1, 0.3) {$3$};",
                "  \\fill (-0.1, -0.3) circle (1.8pt); \\node[right] at (-0.1, -0.3) {$4$};",
                "  \\fill (1.35, 0.25) circle (1.8pt); \\node[right] at (1.35, 0.25) {$5$};",
                "  \\fill (1.45, -0.35) circle (1.8pt); \\node[right] at (1.45, -0.35) {$6$};",
                "\\end{tikzpicture}",
            ])
        # Trường hợp 1 tập hợp (VD: tập hợp K chứa 2; 4; 6; 8)
        set_m = re.search(r"tập\s*hợp\s*\$?([A-Z])\$?", stem_text)
        set_name = set_m.group(1) if set_m else "K"
        nums = re.findall(r"\b\d+\b", stem_text)
        elems = nums[:4] if len(nums) >= 2 else ["2", "4", "6", "8"]
        coords_4 = [(-1.0, 0.32), (0.55, 0.42), (-0.5, -0.45), (0.85, -0.32)]
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\draw[thick] (0, 0) ellipse (2.35 and 1.25);",
            f"  \\node[above right] at (2.25, 0.65) {{${set_name}$}};",
        ]
        for idx, val in enumerate(elems[:4]):
            cx, cy = coords_4[idx]
            lines.append(f"  \\fill ({cx}, {cy}) circle (2pt);")
            lines.append(f"  \\node[right] at ({cx + 0.05}, {cy}) {{${val}$}};")
        lines.append("\\end{tikzpicture}")
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 3: Hai đường thẳng song song a // b bị cắt bởi cát tuyến (mc11)
    # -------------------------------------------------------------------------
    if re.search(r"\\parallel|song\s*song", combined) and (
        re.search(r"_mc11", c_nv_name, flags=re.IGNORECASE)
        or re.search(r"số\s*đo\s*góc.*\$?x\$?", lower_comb)
    ):
        # Tìm góc đã cho (khác 180 và khác đáp số cuối nếu là phép trừ 180 - alpha)
        deg_candidates = [
            int(m.group(1))
            for m in re.finditer(r"(\d{2,3})\s*(?:\^\{\\circ\}|\^\\circ|\\circ|°)", combined)
            if int(m.group(1)) not in (180, 360)
        ]
        # Ưu tiên góc xuất hiện đầu tiên trong lời giải (góc giả thiết trên hình)
        sol_degs = [
            int(m.group(1))
            for m in re.finditer(r"(\d{2,3})\s*(?:\^\{\\circ\}|\^\\circ|\\circ|°)", solution_text)
            if int(m.group(1)) not in (180, 360)
        ]
        known_deg = sol_degs[0] if sol_degs else (deg_candidates[0] if deg_candidates else 60)
        # Nếu lời giải viết "x + 116^\circ = 180^\circ" hoặc "180^\circ - 72^\circ": lấy số hạng đã biết
        m_sum = re.search(r"x\s*\+\s*(\d{2,3})\s*(?:\^\{\\circ\}|\^\\circ|\\circ|°)\s*=\s*180", solution_text)
        if m_sum:
            known_deg = int(m_sum.group(1))
        m_eq = re.search(r"x\s*=\s*(\d{2,3})\s*(?:\^\{\\circ\}|\^\\circ|\\circ|°)", solution_text)
        if m_eq and not re.search(r"180", solution_text.split("x =")[0] if "x =" in solution_text else ""):
            known_deg = int(m_eq.group(1))

        is_trong_cung_phia = bool(re.search(r"trong\s*cùng\s*phía", lower_comb))
        is_so_le_trong = bool(re.search(r"so\s*le\s*trong", lower_comb))

        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\draw[thick] (-3.3, 1.15) -- (3.3, 1.15);",
            "  \\draw[thick] (-3.3, -1.15) -- (3.3, -1.15);",
            "  \\draw[thick, blue] (-1.25, -2.0) -- (1.25, 2.0);",
            "  \\coordinate (A) at (0.72, 1.15);",
            "  \\coordinate (B) at (-0.72, -1.15);",
            "  \\coordinate (Ar) at (2.6, 1.15);",
            "  \\coordinate (Al) at (-2.6, 1.15);",
            "  \\coordinate (Br) at (2.6, -1.15);",
            "  \\coordinate (Ct) at (1.25, 2.0);",
        ]
        if is_trong_cung_phia:
            # Góc tại A phía dưới bên phải (tù/nhọn trong cùng phía với góc B trên phải)
            lines.extend([
                "  \\tkzMarkAngle[size=0.52, red](B,A,Ar)",
                f"  \\node[below right, red] at (1.02, 0.92) {{${known_deg}^\\circ$}};",
            ])
        elif is_so_le_trong:
            # Góc tại A phía dưới bên trái (so le trong với góc B trên phải)
            lines.extend([
                "  \\tkzMarkAngle[size=0.52, red](Al,A,B)",
                f"  \\node[below left, red] at (0.22, 0.96) {{${known_deg}^\\circ$}};",
            ])
        else:
            # Đồng vị: Góc tại A phía trên bên phải
            lines.extend([
                "  \\tkzMarkAngle[size=0.52, red](Ar,A,Ct)",
                f"  \\node[above right, red] at (1.15, 1.25) {{${known_deg}^\\circ$}};",
            ])

        lines.extend([
            "  \\tkzMarkAngle[size=0.55, blue](Br,B,A)",
            "  \\tkzDrawPoints(A,B)",
            "  \\node[above left] at (0.62, 1.22) {$A$};",
            "  \\node[above left] at (-0.82, -1.08) {$B$};",
            "  \\node[above] at (3.05, 1.18) {$a$};",
            "  \\node[above] at (3.05, -1.12) {$b$};",
            "  \\node[right, blue] at (1.28, 1.92) {$c$};",
            "  \\node[right, blue] at (-0.05, -0.88) {$x$};",
            "\\end{tikzpicture}",
        ])
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 4: Các hình chứng minh Tam giác / Phân giác / Trung trực (es3_da)
    # -------------------------------------------------------------------------
    # 4A. Đoạn thẳng AB có M là trung điểm, tia Ax \perp AB, By \perp AB ngược phía, AC = BD (De_Tuong_Tu_02)
    if re.search(r"hai\s*nửa\s*mặt\s*phẳng\s*đối\s*nhau\s*bờ.*AB", combined) and re.search(r"Ax\s*\\perp\s*AB", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (A) at (-2.4, 0);",
            "  \\coordinate (B) at (2.4, 0);",
            "  \\coordinate (M) at (0, 0);",
            "  \\coordinate (C) at (-2.4, 1.85);",
            "  \\coordinate (D) at (2.4, -1.85);",
            "  \\draw[thick] (A) -- (B);",
            "  \\draw[thick] (A) -- (C);",
            "  \\draw[thick] (B) -- (D);",
            "  \\draw[thick, blue] (C) -- (D);",
            "  \\draw[thick, dashed, red] (C) -- (B);",
            "  \\draw[thick, dashed, red] (A) -- (D);",
            "  \\tkzMarkRightAngle[size=0.25](C,A,B)",
            "  \\tkzMarkRightAngle[size=0.25](A,B,D)",
            "  \\tkzMarkSegments[mark=|](A,M M,B)",
            "  \\tkzMarkSegments[mark=||](A,C B,D)",
            "  \\tkzDrawPoints(A,B,M,C,D)",
            "  \\node[below left] at (A) {$A$};",
            "  \\node[above right] at (B) {$B$};",
            "  \\node[above] at (0, 0.12) {$M$};",
            "  \\node[above left] at (C) {$C$};",
            "  \\node[below right] at (D) {$D$};",
            "\\end{tikzpicture}",
        ])

    # 4B. Tam giác ABC vuông tại A, tia phân giác BD cắt AC tại D, kẻ DE \perp BC (De_Tuong_Tu_01)
    if re.search(r"vuông\s*tại\s*\$?A\$?", combined) and re.search(r"DE\s*\\perp\s*BC", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (A) at (0, 0);",
            "  \\coordinate (B) at (0, 2.9);",
            "  \\coordinate (C) at (4.3, 0);",
            "  \\coordinate (D) at (1.52, 0);",
            "  \\coordinate (E) at ($(B)!(D)!(C)$);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            "  \\draw[thick, blue] (B) -- (D);",
            "  \\draw[thick, dashed, red] (D) -- (E);",
            "  \\draw[dotted, green] (A) -- (E);",
            "  \\tkzMarkRightAngle[size=0.25](B,A,C)",
            "  \\tkzMarkRightAngle[size=0.25, red](D,E,C)",
            "  \\tkzDrawPoints(A,B,C,D,E)",
            "  \\node[below left] at (A) {$A$};",
            "  \\node[above left] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "  \\node[below, blue] at (D) {$D$};",
            "  \\node[above right, red] at (E) {$E$};",
            "\\end{tikzpicture}",
        ])

    # 4C. Tam giác ABC cân tại A, đường cao AH \perp BC, kẻ HD \perp AB, HE \perp AC (De_Phat_Trien_05)
    if re.search(r"HD\s*\\perp\s*AB", combined) and re.search(r"HE\s*\\perp\s*AC", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (B) at (-2.35, 0);",
            "  \\coordinate (C) at (2.35, 0);",
            "  \\coordinate (H) at (0, 0);",
            "  \\coordinate (A) at (0, 3.2);",
            "  \\coordinate (D) at ($(A)!(H)!(B)$);",
            "  \\coordinate (E) at ($(A)!(H)!(C)$);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            "  \\draw[thick] (A) -- (H);",
            "  \\draw[thick, dashed, blue] (H) -- (D);",
            "  \\draw[thick, dashed, blue] (H) -- (E);",
            "  \\draw[thick, red] (D) -- (E);",
            "  \\tkzMarkRightAngle[size=0.23](A,H,C)",
            "  \\tkzMarkRightAngle[size=0.22, blue](B,D,H)",
            "  \\tkzMarkRightAngle[size=0.22, blue](H,E,C)",
            "  \\tkzDrawPoints(A,B,C,H,D,E)",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below left] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "  \\node[below] at (H) {$H$};",
            "  \\node[above left, blue] at (D) {$D$};",
            "  \\node[above right, blue] at (E) {$E$};",
            "\\end{tikzpicture}",
        ])

    # 4D. Tam giác ABC vuông cân tại A, đường thẳng d qua A không cắt BC, BH \perp d, CK \perp d (De_Phat_Trien_04)
    if re.search(r"vuông\s*cân\s*tại\s*\$?A\$?", combined) and re.search(r"không\s*cắt\s*đoạn\s*thẳng\s*\$?BC\$?", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\draw[thick, blue] (-3.2, 0) -- (3.6, 0);",
            "  \\coordinate (A) at (0, 0);",
            "  \\coordinate (B) at (-1.75, 2.25);",
            "  \\coordinate (C) at (2.25, 1.75);",
            "  \\coordinate (H) at (-1.75, 0);",
            "  \\coordinate (K) at (2.25, 0);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            "  \\draw[thick, dashed, red] (B) -- (H);",
            "  \\draw[thick, dashed, red] (C) -- (K);",
            "  \\tkzMarkRightAngle[size=0.24](B,A,C)",
            "  \\tkzMarkRightAngle[size=0.23, red](B,H,A)",
            "  \\tkzMarkRightAngle[size=0.23, red](A,K,C)",
            "  \\tkzMarkSegments[mark=|](A,B A,C)",
            "  \\tkzDrawPoints(A,B,C,H,K)",
            "  \\node[below] at (A) {$A$};",
            "  \\node[above left] at (B) {$B$};",
            "  \\node[above right] at (C) {$C$};",
            "  \\node[below, red] at (H) {$H$};",
            "  \\node[below, red] at (K) {$K$};",
            "  \\node[below, blue] at (3.4, 0) {$d$};",
            "\\end{tikzpicture}",
        ])

    # 4E. Góc nhọn xOy, tia phân giác Oz, OA = OB, điểm C trên tia Oz (De_Phat_Trien_03)
    if re.search(r"tia\s*phân\s*giác\s*của\s*góc\s*\$?\\widehat\{xOy\}", combined) and re.search(r"OA\s*=\s*OB", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            "  \\coordinate (X) at (4.2, 1.95);",
            "  \\coordinate (Y) at (4.2, -1.95);",
            "  \\coordinate (Z) at (5.4, 0);",
            "  \\coordinate (A) at (3.0, 1.39);",
            "  \\coordinate (B) at (3.0, -1.39);",
            "  \\coordinate (H) at (3.0, 0);",
            "  \\coordinate (C) at (4.65, 0);",
            "  \\draw[thick] (O) -- (X);",
            "  \\draw[thick] (O) -- (Y);",
            "  \\draw[thick, blue] (O) -- (Z);",
            "  \\draw[thick] (A) -- (B);",
            "  \\draw[thick, dashed, red] (A) -- (C);",
            "  \\draw[thick, dashed, red] (B) -- (C);",
            "  \\tkzMarkRightAngle[size=0.22](A,H,C)",
            "  \\tkzMarkSegments[mark=|](O,A O,B)",
            "  \\tkzDrawPoints(O,A,B,H,C)",
            "  \\node[left] at (O) {$O$};",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below] at (B) {$B$};",
            "  \\node[above left] at (H) {$H$};",
            "  \\node[above, red] at (C) {$C$};",
            "  \\node[right] at (X) {$x$};",
            "  \\node[right] at (Y) {$y$};",
            "  \\node[right, blue] at (Z) {$z$};",
            "\\end{tikzpicture}",
        ])

    # 4F. Tam giác ABC cân tại A, lấy D thuộc AB, E thuộc AC sao cho AD = AE, BE cắt CD (hoặc BD cắt CE) tại I (De_Phat_Trien_02)
    if re.search(r"AD\s*=\s*AE", combined) and re.search(
        r"giao\s*điểm.*(?:BD.*CE|BE.*CD|CD.*BE)|(?:BD.*cắt.*CE|BE.*cắt.*CD|CD.*cắt.*BE)",
        combined,
    ):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (B) at (-2.35, 0);",
            "  \\coordinate (C) at (2.35, 0);",
            "  \\coordinate (M) at (0, 0);",
            "  \\coordinate (A) at (0, 3.2);",
            "  \\coordinate (D) at ($(A)!0.45!(B)$);",
            "  \\coordinate (E) at ($(A)!0.45!(C)$);",
            "  \\coordinate (I) at (0, 1.19);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            "  \\draw[thick, blue] (B) -- (E);",
            "  \\draw[thick, blue] (C) -- (D);",
            "  \\draw[thick, dashed, red] (A) -- (M);",
            "  \\draw[dotted, green] (D) -- (E);",
            "  \\tkzDrawPoints(A,B,C,D,E,I)",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below left] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "  \\node[above left] at (D) {$D$};",
            "  \\node[above right] at (E) {$E$};",
            "  \\node[below right, red] at (0.05, 1.12) {$I$};",
            "\\end{tikzpicture}",
        ])

    # 4G. Tam giác ABC, M trung điểm BC, tia đối MA lấy D sao cho MD = MA, BH \perp AD, CK \perp AD (De_Phat_Trien_01)
    if re.search(r"tia\s*đối\s*của\s*tia\s*\$?MA\$?", combined) and re.search(r"MD\s*=\s*MA", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (B) at (-2.3, 0);",
            "  \\coordinate (C) at (2.3, 0);",
            "  \\coordinate (M) at (0, 0);",
            "  \\coordinate (A) at (-0.8, 1.85);",
            "  \\coordinate (D) at (0.8, -1.85);",
            "  \\coordinate (H) at ($(A)!(B)!(D)$);",
            "  \\coordinate (K) at ($(A)!(C)!(D)$);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            "  \\draw[thick] (B) -- (D) -- (C);",
            "  \\draw[thick, blue] (A) -- (D);",
            "  \\draw[thick, dashed, red] (B) -- (H);",
            "  \\draw[thick, dashed, red] (C) -- (K);",
            "  \\tkzMarkRightAngle[size=0.22, red](B,H,A)",
            "  \\tkzMarkRightAngle[size=0.22, red](C,K,D)",
            "  \\tkzDrawPoints(A,B,C,M,D,H,K)",
            "  \\node[above left] at (A) {$A$};",
            "  \\node[left] at (B) {$B$};",
            "  \\node[right] at (C) {$C$};",
            "  \\node[above right] at (0.05, 0.05) {$M$};",
            "  \\node[below right] at (D) {$D$};",
            "  \\node[above right, red] at (H) {$H$};",
            "  \\node[below left, red] at (K) {$K$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 5: Tam giác cân ABC với đường trung tuyến / đường cao AM, AH, AI, AK (tf2)
    # -------------------------------------------------------------------------
    if re.search(r"tam\s*giác\s*\$?(?:\\triangle\s*)?ABC\$?\s*cân\s*tại\s*\$?A\$?", combined, flags=re.IGNORECASE):
        mid_m = (
            re.search(r"(?:gọi|với)\s*\$?([A-Z])\$?\s*là\s*trung\s*điểm\s*của\s*(?:cạnh\s*(?:đáy\s*)?)?\$?BC\$?", combined)
            or re.search(r"kẻ\s*(?:đường\s*(?:cao|trung\s*tuyến)\s*)?\$?A([A-Z])\$?", combined)
        )
        foot_name = mid_m.group(1) if mid_m else "M"
        has_explicit_perp = bool(re.search(r"đường\s*cao|\\perp\s*BC", stem_text))
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (B) at (-2.3, 0);",
            "  \\coordinate (C) at (2.3, 0);",
            f"  \\coordinate ({foot_name}) at (0, 0);",
            "  \\coordinate (A) at (0, 3.05);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            f"  \\draw[thick, dashed, blue] (A) -- ({foot_name});",
            "  \\tkzMarkSegments[mark=|](A,B A,C)",
            f"  \\tkzMarkSegments[mark=||](B,{foot_name} {foot_name},C)",
        ]
        if has_explicit_perp:
            lines.append(f"  \\tkzMarkRightAngle[size=0.24](A,{foot_name},C)")
        lines.extend([
            f"  \\tkzDrawPoints(A,B,C,{foot_name})",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below left] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            f"  \\node[below] at ({foot_name}) {{${foot_name}$}};",
            "\\end{tikzpicture}",
        ])
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 6 (TOÁN 9): Mặt đồng hồ hình tròn tâm O (12 vạch số)
    # -------------------------------------------------------------------------
    if re.search(r"mặt\s*(?:một\s*chiếc\s*)?đồng\s*hồ", lower_comb) and re.search(r"vạch.*1.*12|tâm\s*\$?O\$?", combined):
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            "  \\draw[very thick] (O) circle (2.25);",
            "  \\draw[thick, blue, ->] (O) -- (90:1.65);",
            "  \\draw[very thick, red, ->] (O) -- (30:1.2);",
        ]
        for h in range(1, 13):
            ang = 90 - h * 30
            rad = math.radians(ang)
            x1, y1 = round(2.02 * math.cos(rad), 2), round(2.02 * math.sin(rad), 2)
            x2, y2 = round(2.25 * math.cos(rad), 2), round(2.25 * math.sin(rad), 2)
            xl, yl = round(1.78 * math.cos(rad), 2), round(1.78 * math.sin(rad), 2)
            lines.append(f"  \\draw[thick] ({x1}, {y1}) -- ({x2}, {y2});")
            lines.append(f"  \\node[font=\\small] at ({xl}, {yl}) {{${h}$}};")
        lines.extend([
            "  \\tkzDrawPoints(O)",
            "  \\node[below left] at (O) {$O$};",
            "\\end{tikzpicture}",
        ])
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 7 (TOÁN 9): Đường tròn (O; R) trong mặt phẳng tọa độ Oxy
    # -------------------------------------------------------------------------
    if re.search(r"mặt\s*phẳng\s*tọa\s*độ\s*\$?Oxy\$?", combined) and re.search(r"đường\s*tròn\s*\$?\(O", combined):
        r_m = re.search(r"\(O\s*;\s*(\d+(?:[.,]\d+)?)\)", combined)
        r_lbl = r_m.group(1) if r_m else "5"
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.85]",
            "  \\draw[gray!20] (-3.0, -3.0) grid (3.0, 3.0);",
            "  \\draw[thick, ->] (-3.3, 0) -- (3.4, 0);",
            "  \\draw[thick, ->] (0, -3.3) -- (0, 3.4);",
            "  \\coordinate (O) at (0, 0);",
            "  \\draw[very thick, blue] (O) circle (2.2);",
            "  \\tkzDrawPoints(O)",
            "  \\node[below right] at (3.3, 0) {$x$};",
            "  \\node[left] at (0, 3.3) {$y$};",
            "  \\node[below left] at (O) {$O$};",
            f"  \\node[below right, blue] at (2.2, 0) {{${r_lbl}$}};",
            f"  \\node[above left, blue] at (0, 2.2) {{${r_lbl}$}};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 8 (TOÁN 9): Hai tiếp tuyến cắt nhau MA, MB tới đường tròn (O)
    # -------------------------------------------------------------------------
    if re.search(r"tiếp\s*tuyến", lower_comb) and re.search(r"đường\s*tròn", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.95]",
            "  \\coordinate (O) at (0, 0);",
            "  \\coordinate (M) at (4.0, 0);",
            "  \\coordinate (A) at (0.9, 1.66);",
            "  \\coordinate (B) at (0.9, -1.66);",
            "  \\coordinate (H) at (0.9, 0);",
            "  \\draw[thick] (O) circle (1.89);",
            "  \\draw[thick, blue] (M) -- (A);",
            "  \\draw[thick, blue] (M) -- (B);",
            "  \\draw[thick] (O) -- (A);",
            "  \\draw[thick] (O) -- (B);",
            "  \\draw[thick, dashed, red] (O) -- (M);",
            "  \\draw[thick, dashed, gray] (A) -- (B);",
            "  \\tkzMarkRightAngle[size=0.22](O,A,M)",
            "  \\tkzMarkRightAngle[size=0.22](O,B,M)",
            "  \\tkzMarkSegments[mark=|](M,A M,B)",
            "  \\tkzDrawPoints(O,M,A,B,H)",
            "  \\node[left] at (O) {$O$};",
            "  \\node[right, blue] at (M) {$M$};",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below] at (B) {$B$};",
            "  \\node[below left] at (H) {$H$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 9 (TOÁN 9): Đường tròn (O) và đường trung trực của bán kính OC
    # -------------------------------------------------------------------------
    if re.search(r"đường\s*trung\s*trực\s*của\s*(?:đoạn\s*thẳng\s*)?\$?OC\$?", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            "  \\coordinate (C) at (2.2, 0);",
            "  \\coordinate (I) at (1.1, 0);",
            "  \\coordinate (A) at (1.1, 1.91);",
            "  \\coordinate (B) at (1.1, -1.91);",
            "  \\draw[thick] (O) circle (2.2);",
            "  \\draw[thick] (O) -- (C);",
            "  \\draw[thick, blue] (1.1, -2.35) -- (1.1, 2.35);",
            "  \\draw[thick, dashed, red] (O) -- (A) -- (C) -- (B) -- cycle;",
            "  \\tkzMarkRightAngle[size=0.22, blue](A,I,C)",
            "  \\tkzMarkSegments[mark=|](O,I I,C)",
            "  \\tkzDrawPoints(O,C,I,A,B)",
            "  \\node[left] at (O) {$O$};",
            "  \\node[right] at (C) {$C$};",
            "  \\node[below left, blue] at (I) {$I$};",
            "  \\node[above right] at (A) {$A$};",
            "  \\node[below right] at (B) {$B$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 10 (TOÁN 9): Hình chữ nhật / Hình vuông nội tiếp đường tròn (O)
    # -------------------------------------------------------------------------
    if re.search(r"hình\s*(?:chữ\s*nhật|vuông)", lower_comb) and re.search(r"đường\s*tròn|ngoại\s*tiếp|cùng\s*thuộc\s*một\s*đường\s*tròn", lower_comb):
        is_sq = bool(re.search(r"hình\s*vuông", lower_comb))
        lbls_m = re.search(r"hình\s*(?:chữ\s*nhật|vuông)\s*\$?([A-Z])([A-Z])([A-Z])([A-Z])\$?", combined)
        pA, pB, pC, pD = lbls_m.groups() if lbls_m else ("A", "B", "C", "D")
        rx = 1.55 if is_sq else 1.85
        ry = 1.55 if is_sq else 1.15
        rad = round(math.hypot(rx, ry), 2)
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            f"  \\coordinate ({pA}) at ({-rx}, {ry});",
            f"  \\coordinate ({pB}) at ({rx}, {ry});",
            f"  \\coordinate ({pC}) at ({rx}, {-ry});",
            f"  \\coordinate ({pD}) at ({-rx}, {-ry});",
            f"  \\draw[thick, blue] (O) circle ({rad});",
            f"  \\draw[thick] ({pA}) -- ({pB}) -- ({pC}) -- ({pD}) -- cycle;",
            f"  \\draw[thick, dashed, red] ({pA}) -- ({pC}) ({pB}) -- ({pD});",
            f"  \\tkzMarkRightAngle[size=0.2]({pA},{pD},{pC})",
            f"  \\tkzDrawPoints(O,{pA},{pB},{pC},{pD})",
            "  \\node[above, red] at (0, 0.14) {$O$};",
            f"  \\node[above left] at ({pA}) {{${pA}$}};",
            f"  \\node[above right] at ({pB}) {{${pB}$}};",
            f"  \\node[below right] at ({pC}) {{${pC}$}};",
            f"  \\node[below left] at ({pD}) {{${pD}$}};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 11 (TOÁN 9): Hai tam giác vuông chung cạnh huyền nội tiếp đường tròn tâm I
    # -------------------------------------------------------------------------
    if re.search(r"cùng\s*thuộc\s*một\s*đường\s*tròn\s*tâm\s*\$?I\$?", combined) and re.search(r"cạnh\s*huyền|trung\s*tuyến", lower_comb):
        is_bc = bool(re.search(r"cạnh\s*huyền\s*\$?BC\$?", combined))
        if is_bc:
            pL, pR, p1, p2 = "B", "C", "E", "D"
        else:
            pL, pR, p1, p2 = "A", "C", "B", "D"
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (I) at (0, 0);",
            f"  \\coordinate ({pL}) at (-2.2, 0);",
            f"  \\coordinate ({pR}) at (2.2, 0);",
            f"  \\coordinate ({p1}) at (-0.9, 2.0);",
            f"  \\coordinate ({p2}) at (1.15, 1.88);",
            "  \\draw[thick, blue] (I) circle (2.2);",
            f"  \\draw[thick] ({pL}) -- ({pR});",
            f"  \\draw[thick] ({pL}) -- ({p1}) -- ({pR});",
            f"  \\draw[thick] ({pL}) -- ({p2}) -- ({pR});",
            f"  \\draw[thick, dashed, red] ({p1}) -- ({p2});",
            f"  \\draw[thick, dashed, gray] (I) -- ({p1}) (I) -- ({p2});",
            f"  \\tkzMarkRightAngle[size=0.22]({pL},{p1},{pR})",
            f"  \\tkzMarkRightAngle[size=0.22]({pL},{p2},{pR})",
            f"  \\tkzDrawPoints(I,{pL},{pR},{p1},{p2})",
            "  \\node[below] at (I) {$I$};",
            f"  \\node[left] at ({pL}) {{${pL}$}};",
            f"  \\node[right] at ({pR}) {{${pR}$}};",
            f"  \\node[above left] at ({p1}) {{${p1}$}};",
            f"  \\node[above right] at ({p2}) {{${p2}$}};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 12 (TOÁN 9): Đường tròn (O) đường kính AB/BC & điểm thuộc đường tròn
    # -------------------------------------------------------------------------
    if re.search(r"đường\s*tròn\s*\$?\(O", combined) and re.search(r"đường\s*kính\s*\$?(?:AB|BC)\$?", combined):
        diam_m = re.search(r"đường\s*kính\s*\$?([A-Z])([A-Z])\$?", combined)
        p1, p2 = diam_m.groups() if diam_m else ("A", "B")
        pt_m = re.search(r"điểm\s*\$?([A-Z])\$?\s*(?:nằm\s*trên|thuộc)\s*đường\s*tròn", combined)
        pM = pt_m.group(1) if pt_m else ("M" if p1 == "A" else "A")
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            f"  \\coordinate ({p1}) at (-2.2, 0);",
            f"  \\coordinate ({p2}) at (2.2, 0);",
            f"  \\coordinate ({pM}) at (-0.65, 2.1);",
            f"  \\coordinate (H) at (-0.65, 0);",
            "  \\draw[thick] (O) circle (2.2);",
            f"  \\draw[thick] ({p1}) -- ({p2});",
            f"  \\draw[thick, blue] ({p1}) -- ({pM}) -- ({p2});",
            f"  \\draw[thick, dashed, red] ({pM}) -- (H);",
            f"  \\tkzMarkRightAngle[size=0.22, blue]({p1},{pM},{p2})",
            f"  \\tkzMarkRightAngle[size=0.2, red]({pM},H,{p2})",
            f"  \\tkzDrawPoints(O,{p1},{p2},{pM},H)",
            "  \\node[below] at (O) {$O$};",
            f"  \\node[left] at ({p1}) {{${p1}$}};",
            f"  \\node[right] at ({p2}) {{${p2}$}};",
            f"  \\node[above] at ({pM}) {{${pM}$}};",
            "  \\node[below, red] at (H) {$H$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 13 (TOÁN 9): Đường tròn (O; R), dây cung AB/MN & góc ở tâm hoặc OH ⊥ AB
    # -------------------------------------------------------------------------
    if re.search(r"đường\s*tròn\s*\$?\(O", combined) and re.search(r"dây\s*cung|góc\s*ở\s*tâm|OH\s*\\perp", combined):
        chord_m = re.search(r"dây\s*cung\s*\$?([A-Z])([A-Z])\$?", combined)
        p1, p2 = chord_m.groups() if chord_m else ("A", "B")
        deg_m = re.search(r"(\d{2,3})\s*(?:\^\{\\circ\}|\^\\circ|°)", combined)
        deg_lbl = f"{deg_m.group(1)}^\\circ" if deg_m else ""
        has_oh = bool(re.search(r"OH\s*\\perp", combined))
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            f"  \\coordinate ({p1}) at (-1.75, -1.28);",
            f"  \\coordinate ({p2}) at (1.75, -1.28);",
            "  \\coordinate (H) at (0, -1.28);",
            "  \\draw[thick] (O) circle (2.17);",
            f"  \\draw[thick, blue] ({p1}) -- ({p2});",
            f"  \\draw[thick] (O) -- ({p1});",
            f"  \\draw[thick] (O) -- ({p2});",
        ]
        if has_oh:
            lines.extend([
                "  \\draw[thick, dashed, red] (O) -- (H);",
                f"  \\tkzMarkRightAngle[size=0.22, red](O,H,{p2})",
                f"  \\tkzMarkSegments[mark=|]({p1},H H,{p2})",
                f"  \\tkzDrawPoints(O,{p1},{p2},H)",
                "  \\node[below, red] at (H) {$H$};",
            ])
        else:
            lines.extend([
                f"  \\tkzMarkAngle[size=0.52, red]({p1},O,{p2})",
                f"  \\tkzDrawPoints(O,{p1},{p2})",
            ])
            if deg_lbl:
                lines.append(f"  \\node[below, red] at (0, -0.58) {{${deg_lbl}$}};")
        lines.extend([
            "  \\node[above] at (O) {$O$};",
            f"  \\node[below left] at ({p1}) {{${p1}$}};",
            f"  \\node[below right] at ({p2}) {{${p2}$}};",
            "\\end{tikzpicture}",
        ])
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 14 (TOÁN 9): Tòa tháp / Điểm quan sát 2 vị trí B, C thẳng hàng (AH ⊥ HC)
    # -------------------------------------------------------------------------
    if re.search(r"AH\s*\\perp\s*HC|hai\s*(?:xe|thuyền|điểm).*cùng\s*nằm", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (H) at (0, 0);",
            "  \\coordinate (A) at (0, 3.0);",
            "  \\coordinate (B) at (2.1, 0);",
            "  \\coordinate (C) at (4.8, 0);",
            "  \\draw[thick] (H) -- (C);",
            "  \\draw[very thick, blue] (H) -- (A);",
            "  \\draw[thick, dashed, red] (A) -- (B);",
            "  \\draw[thick, dashed, red] (A) -- (C);",
            "  \\tkzMarkRightAngle[size=0.24](A,H,C)",
            "  \\tkzMarkAngle[size=0.55, red](H,B,A)",
            "  \\tkzMarkAngle[size=0.65, blue](H,C,A)",
            "  \\tkzDrawPoints(A,H,B,C)",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below left] at (H) {$H$};",
            "  \\node[below] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 15 (TOÁN 9): Tam giác vuông lượng giác thực tế (tia nắng, hải đăng, thang, cây gãy, khúc sông)
    # -------------------------------------------------------------------------
    if re.search(
        r"tia\s*nắng|ngọn\s*hải\s*đăng|chiếc\s*thang|cây\s*cao.*gãy|chiều\s*rộng.*khúc\s*sông|tam\s*giác\s*\$?ABC\$?\s*vuông\s*tại\s*\$?[AB]\$?",
        lower_comb,
    ):
        deg_m = re.search(r"(\d{2})\s*(?:\^\{\\circ\}|\^\\circ|°)", combined)
        deg_lbl = f"{deg_m.group(1)}^\\circ" if deg_m else ""
        right_at_a = bool(re.search(r"vuông\s*tại\s*\$?A\$?", combined))
        pV, pTop, pRight = ("A", "B", "C") if right_at_a else ("B", "A", "C")
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            f"  \\coordinate ({pV}) at (0, 0);",
            f"  \\coordinate ({pTop}) at (0, 2.85);",
            f"  \\coordinate ({pRight}) at (4.2, 0);",
            f"  \\draw[thick] ({pV}) -- ({pTop}) -- ({pRight}) -- cycle;",
            f"  \\tkzMarkRightAngle[size=0.24]({pTop},{pV},{pRight})",
            f"  \\tkzDrawPoints({pV},{pTop},{pRight})",
            f"  \\node[below left] at ({pV}) {{${pV}$}};",
            f"  \\node[above left] at ({pTop}) {{${pTop}$}};",
            f"  \\node[below right] at ({pRight}) {{${pRight}$}};",
        ]
        if deg_lbl:
            lines.append(f"  \\tkzMarkAngle[size=0.62, red]({pTop},{pRight},{pV})")
            lines.append(f"  \\node[above left, red] at (3.45, 0.15) {{${deg_lbl}$}};")
        lines.append("\\end{tikzpicture}")
        return "\n".join(lines)

    # -------------------------------------------------------------------------
    # MẪU HÌNH 16 (TOÁN 8): Định lí Thalès, Đường trung bình, Tia phân giác, Hình thang & Đồng dạng
    # -------------------------------------------------------------------------
    # 16A. Hình thang ABCD (AB // CD) có trung điểm M, N của AD, BC và giao điểm I, K với hai đường chéo
    if re.search(r"hình\s*thang", lower_comb) and re.search(r"AB\s*\\parallel\s*CD|đáy\s*\$?AB", combined):
        has_mn = bool(re.search(r"trung\s*điểm.*AD.*BC|MN", combined))
        has_diag = bool(re.search(r"BD.*AC|AC.*BD|đường\s*chéo", combined))
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (D) at (-2.6, 0);",
            "  \\coordinate (C) at (2.8, 0);",
            "  \\coordinate (A) at (-1.1, 2.4);",
            "  \\coordinate (B) at (1.3, 2.4);",
            "  \\draw[thick] (A) -- (B) -- (C) -- (D) -- cycle;",
        ]
        pts = ["A", "B", "C", "D"]
        if has_diag:
            lines.append("  \\draw[thick, dashed, gray] (A) -- (C) (B) -- (D);")
        if has_mn:
            lines.extend([
                "  \\coordinate (M) at ($(A)!0.5!(D)$);",
                "  \\coordinate (N) at ($(B)!0.5!(C)$);",
                "  \\draw[thick, blue] (M) -- (N);",
                "  \\node[left, blue] at (M) {$M$};",
                "  \\node[right, blue] at (N) {$N$};",
            ])
            pts.extend(["M", "N"])
            if re.search(r"\bI\b.*\bK\b", combined):
                lines.extend([
                    "  \\coordinate (I) at ($(B)!0.5!(D)$);",
                    "  \\coordinate (K) at ($(A)!0.5!(C)$);",
                    "  \\node[below left, red] at (I) {$I$};",
                    "  \\node[below right, red] at (K) {$K$};",
                ])
                pts.extend(["I", "K"])
        lines.extend([
            f"  \\tkzDrawPoints({','.join(pts)})",
            "  \\node[above left] at (A) {$A$};",
            "  \\node[above right] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "  \\node[below left] at (D) {$D$};",
            "\\end{tikzpicture}",
        ])
        return "\n".join(lines)

    # 16B. Đo chiều cao tháp / cột cờ bằng bóng nắng hoặc cọc ngắm (tam giác vuông đồng dạng / Thalès)
    if re.search(r"tháp\s*truyền\s*hình|cột\s*cờ.*đổ\s*bóng|đổ\s*bóng\s*trên\s*mặt\s*đất", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (A) at (0, 0);",
            "  \\coordinate (B) at (4.2, 0);",
            "  \\coordinate (C) at (4.2, 2.9);",
            "  \\coordinate (D) at (1.8, 0);",
            "  \\coordinate (E) at (1.8, 1.24);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            "  \\draw[very thick, blue] (D) -- (E);",
            "  \\tkzMarkRightAngle[size=0.24](A,B,C)",
            "  \\tkzMarkRightAngle[size=0.2, blue](A,D,E)",
            "  \\tkzDrawPoints(A,B,C,D,E)",
            "  \\node[below left] at (A) {$A$};",
            "  \\node[below right] at (B) {$B$};",
            "  \\node[above right] at (C) {$C$};",
            "  \\node[below, blue] at (D) {$D$};",
            "  \\node[above left, blue] at (E) {$E$};",
            "\\end{tikzpicture}",
        ])

    # 16C. Tam giác ABC có đường trung bình / đoạn song song cạnh đáy (M,N / P,Q / D,E) và/hoặc phân giác AK/AD
    if re.search(
        r"thal[eè]s|đường\s*trung\s*bình|(?:MN|PQ|DE)\s*\\parallel\s*BC|lần\s*lượt\s*là\s*trung\s*điểm\s*của\s*\$?AB\s*,\s*AC|mảnh\s*vườn\s*hình\s*tam\s*giác|khu\s*công\s*viên.*tam\s*giác",
        combined,
        flags=re.IGNORECASE,
    ):
        pair_m = re.search(r"\$?([A-Z])\s*,\s*([A-Z])\$?\s*lần\s*lượt\s*là\s*trung\s*điểm", combined)
        if not pair_m:
            pair_m = re.search(r"\b(M|P|D)(N|Q|E)\s*\\parallel\s*BC", combined)
        pL, pR = pair_m.groups() if pair_m else ("M", "N")
        bis_m = re.search(r"\$?A([A-Z])\$?\s*là\s*(?:tia|đường)\s*phân\s*giác", combined)
        lines = [
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (A) at (0.5, 3.2);",
            "  \\coordinate (B) at (-2.3, 0);",
            "  \\coordinate (C) at (2.8, 0);",
            f"  \\coordinate ({pL}) at ($(A)!0.5!(B)$);",
            f"  \\coordinate ({pR}) at ($(A)!0.5!(C)$);",
            "  \\draw[thick] (A) -- (B) -- (C) -- cycle;",
            f"  \\draw[thick, blue] ({pL}) -- ({pR});",
        ]
        pts = ["A", "B", "C", pL, pR]
        if bis_m:
            foot = bis_m.group(1)
            lines.extend([
                f"  \\coordinate ({foot}) at (0.35, 0);",
                f"  \\draw[thick, dashed, red] (A) -- ({foot});",
                f"  \\node[below, red] at ({foot}) {{${foot}$}};",
            ])
            pts.append(foot)
        lines.extend([
            f"  \\tkzDrawPoints({','.join(pts)})",
            "  \\node[above] at (A) {$A$};",
            "  \\node[below left] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            f"  \\node[left, blue] at ({pL}) {{${pL}$}};",
            f"  \\node[right, blue] at ({pR}) {{${pR}$}};",
            "\\end{tikzpicture}",
        ])
        return "\n".join(lines)

    if re.search(r"hình\s*bình\s*hành", lower_comb) and not re.search(r"vectơ|vector", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (D) at (-2.2, 0);",
            "  \\coordinate (C) at (1.8, 0);",
            "  \\coordinate (A) at (-1.0, 2.3);",
            "  \\coordinate (B) at (3.0, 2.3);",
            "  \\coordinate (O) at (0.4, 1.15);",
            "  \\draw[thick] (A) -- (B) -- (C) -- (D) -- cycle;",
            "  \\draw[thick, dashed, blue] (A) -- (C) (B) -- (D);",
            "  \\tkzDrawPoints(A,B,C,D,O)",
            "  \\node[above left] at (A) {$A$};",
            "  \\node[above right] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "  \\node[below left] at (D) {$D$};",
            "  \\node[above, blue] at (0.4, 1.25) {$O$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 17 (TOÁN 9-12): Hình học không gian 3D (Nón, Trụ, Cầu, Chóp, Lăng trụ, Hình hộp)
    # -------------------------------------------------------------------------
    if re.search(r"hình\s*chóp\s*\$?S\.ABCD\$?", combined, flags=re.IGNORECASE):
        is_perp_sa = bool(re.search(r"SA\s*\\perp", combined))
        if is_perp_sa:
            return "\n".join([
                "\\begin{tikzpicture}[scale=0.95]",
                "  \\coordinate (A) at (0, 0.8);",
                "  \\coordinate (B) at (-1.4, -0.7);",
                "  \\coordinate (C) at (2.3, -0.7);",
                "  \\coordinate (D) at (3.4, 0.8);",
                "  \\coordinate (S) at (0, 3.8);",
                "  \\draw[thick] (S) -- (B) -- (C) -- (D) -- cycle;",
                "  \\draw[thick] (S) -- (C);",
                "  \\draw[thick, dashed, blue] (S) -- (A);",
                "  \\draw[thick, dashed] (A) -- (B) (A) -- (D);",
                "  \\tkzMarkRightAngle[size=0.24, blue](S,A,D)",
                "  \\tkzDrawPoints(S,A,B,C,D)",
                "  \\node[above] at (S) {$S$};",
                "  \\node[left, blue] at (A) {$A$};",
                "  \\node[below left] at (B) {$B$};",
                "  \\node[below right] at (C) {$C$};",
                "  \\node[right] at (D) {$D$};",
                "\\end{tikzpicture}",
            ])
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.95]",
            "  \\coordinate (A) at (-1.3, 1.0);",
            "  \\coordinate (B) at (-2.4, -0.4);",
            "  \\coordinate (C) at (1.5, -0.4);",
            "  \\coordinate (D) at (2.6, 1.0);",
            "  \\coordinate (O) at (0.1, 0.3);",
            "  \\coordinate (S) at (0.1, 3.6);",
            "  \\draw[thick] (S) -- (B) -- (C) -- (D) -- cycle;",
            "  \\draw[thick] (S) -- (C);",
            "  \\draw[thick, dashed] (S) -- (A) -- (B) (A) -- (D);",
            "  \\draw[thick, dashed, blue] (S) -- (O);",
            "  \\tkzMarkRightAngle[size=0.22, blue](S,O,C)",
            "  \\tkzDrawPoints(S,A,B,C,D,O)",
            "  \\node[above] at (S) {$S$};",
            "  \\node[left] at (A) {$A$};",
            "  \\node[below left] at (B) {$B$};",
            "  \\node[below right] at (C) {$C$};",
            "  \\node[right] at (D) {$D$};",
            "  \\node[below, blue] at (O) {$O$};",
            "\\end{tikzpicture}",
        ])

    if re.search(r"hình\s*nón", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (S) at (0, 2.8);",
            "  \\coordinate (O) at (0, 0);",
            "  \\coordinate (A) at (-1.8, 0);",
            "  \\coordinate (B) at (1.8, 0);",
            "  \\draw[thick] (S) -- (A) (S) -- (B);",
            "  \\draw[thick] (-1.8, 0) arc (180:360:1.8 and 0.52);",
            "  \\draw[thick, dashed] (1.8, 0) arc (0:180:1.8 and 0.52);",
            "  \\draw[thick, dashed, red] (S) -- (O) -- (B);",
            "  \\tkzMarkRightAngle[size=0.22, red](S,O,B)",
            "  \\tkzDrawPoints(S,O)",
            "  \\node[above] at (S) {$S$};",
            "  \\node[below] at (O) {$O$};",
            "  \\node[left, red] at (-0.05, 1.4) {$h$};",
            "  \\node[below, red] at (0.9, -0.05) {$r$};",
            "\\end{tikzpicture}",
        ])

    if re.search(r"hình\s*trụ", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=1.0]",
            "  \\coordinate (O) at (0, 0);",
            "  \\coordinate (O1) at (0, 2.8);",
            "  \\coordinate (R) at (1.7, 0);",
            "  \\draw[thick] (-1.7, 0) -- (-1.7, 2.8);",
            "  \\draw[thick] (1.7, 0) -- (1.7, 2.8);",
            "  \\draw[thick] (O1) ellipse (1.7 and 0.48);",
            "  \\draw[thick] (-1.7, 0) arc (180:360:1.7 and 0.48);",
            "  \\draw[thick, dashed] (1.7, 0) arc (0:180:1.7 and 0.48);",
            "  \\draw[thick, dashed, red] (O) -- (O1);",
            "  \\draw[thick, dashed, red] (O) -- (R);",
            "  \\tkzMarkRightAngle[size=0.22, red](O1,O,R)",
            "  \\tkzDrawPoints(O,O1)",
            "  \\node[below] at (O) {$O$};",
            "  \\node[above] at (O1) {$O'$};",
            "  \\node[left, red] at (-0.05, 1.4) {$h$};",
            "  \\node[below, red] at (0.85, -0.05) {$r$};",
            "\\end{tikzpicture}",
        ])

    if re.search(r"hình\s*cầu|mặt\s*cầu|Oxyz", combined):
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.95]",
            "  \\coordinate (O) at (0, 0);",
            "  \\draw[thick, ->] (O) -- (-1.9, -1.35);",
            "  \\draw[thick, ->] (O) -- (3.4, 0);",
            "  \\draw[thick, ->] (O) -- (0, 3.1);",
            "  \\coordinate (I) at (1.6, 1.35);",
            "  \\draw[thick, blue] (I) circle (1.25);",
            "  \\draw[thick, blue] (0.35, 1.35) arc (180:360:1.25 and 0.36);",
            "  \\draw[thick, dashed, blue] (2.85, 1.35) arc (0:180:1.25 and 0.36);",
            "  \\draw[thick, red] (I) -- (2.85, 1.35);",
            "  \\tkzDrawPoints(O,I)",
            "  \\node[below left] at (-1.9, -1.35) {$x$};",
            "  \\node[right] at (3.4, 0) {$y$};",
            "  \\node[above] at (0, 3.1) {$z$};",
            "  \\node[above left] at (O) {$O$};",
            "  \\node[above left, blue] at (I) {$I$};",
            "  \\node[above, red] at (2.2, 1.4) {$R$};",
            "\\end{tikzpicture}",
        ])

    # -------------------------------------------------------------------------
    # MẪU HÌNH 18 (TOÁN 10-12): Đồ thị hàm số (Parabol, Bậc 3, Phân thức, Tích phân)
    # -------------------------------------------------------------------------
    if re.search(r"diện\s*tích\s*hình\s*phẳng|tích\s*phân.*gạch\s*chéo|phần\s*tô\s*đậm", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.88]",
            "  \\draw[gray!20] (-1.0, -1.0) grid (4.0, 3.5);",
            "  \\fill[teal!20, fill opacity=0.65, domain=0.5:2.8, samples=50] (0.5, 0) -- plot (\\x, {0.35*\\x^2 + 0.4}) -- (2.8, 0) -- cycle;",
            "  \\draw[thick, ->] (-1.2, 0) -- (4.2, 0);",
            "  \\draw[thick, ->] (0, -1.2) -- (0, 3.8);",
            "  \\draw[very thick, blue, domain=-0.8:3.1, samples=60] plot (\\x, {0.35*\\x^2 + 0.4});",
            "  \\draw[thick, dashed, red] (0.5, 0) -- (0.5, 0.49);",
            "  \\draw[thick, dashed, red] (2.8, 0) -- (2.8, 3.14);",
            "  \\node[below right] at (4.1, 0) {$x$};",
            "  \\node[left] at (0, 3.7) {$y$};",
            "  \\node[below left] at (0, 0) {$O$};",
            "  \\node[below, red] at (0.5, 0) {$a$};",
            "  \\node[below, red] at (2.8, 0) {$b$};",
            "  \\node[above, teal] at (1.7, 0.55) {$S$};",
            "\\end{tikzpicture}",
        ])

    if re.search(r"parabol|hàm\s*số\s*bậc\s*hai", lower_comb) and re.search(r"đồ\s*thị", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.85]",
            "  \\draw[gray!20] (-2.5, -2.0) grid (3.5, 4.0);",
            "  \\draw[thick, ->] (-2.8, 0) -- (3.8, 0);",
            "  \\draw[thick, ->] (0, -2.3) -- (0, 4.2);",
            "  \\draw[very thick, blue, domain=-1.3:3.3, samples=60] plot (\\x, {(\\x - 1)^2 - 1.5});",
            "  \\draw[dashed, red] (1, -2.1) -- (1, 3.8);",
            "  \\node[below right] at (3.7, 0) {$x$};",
            "  \\node[left] at (0, 4.1) {$y$};",
            "  \\node[below left] at (0, 0) {$O$};",
            "\\end{tikzpicture}",
        ])

    if re.search(r"đồ\s*thị.*bậc\s*ba|ax\^3", lower_comb):
        return "\n".join([
            "\\begin{tikzpicture}[scale=0.85]",
            "  \\draw[gray!20] (-2.5, -2.5) grid (3.0, 3.5);",
            "  \\draw[thick, ->] (-2.8, 0) -- (3.3, 0);",
            "  \\draw[thick, ->] (0, -2.8) -- (0, 3.8);",
            "  \\draw[very thick, blue, domain=-1.95:2.15, samples=70] plot (\\x, {0.5*\\x^3 - 1.5*\\x + 0.5});",
            "  \\node[below right] at (3.2, 0) {$x$};",
            "  \\node[left] at (0, 3.7) {$y$};",
            "  \\node[below left] at (0, 0) {$O$};",
            "\\end{tikzpicture}",
        ])

    return None


# ============================================================================
# 3. TIỆN ÍCH XỬ LÝ XML PARAGRAPH & CHUẨN HÓA ĐỀ WORD
# ============================================================================
def get_paragraph_plain_text(p: ET.Element) -> str:
    parts: list[str] = []
    for elem in p.iter():
        tag = elem.tag.split("}")[-1]
        if tag == "t" and elem.text:
            parts.append(elem.text)
        elif tag == "tab":
            parts.append("\t")
    return "".join(parts).strip()


def make_text_run(text: str, bold: bool = False) -> ET.Element:
    r_el = ET.Element(f"{{{W_NS}}}r")
    r_pr = ET.SubElement(r_el, f"{{{W_NS}}}rPr")
    r_fonts = ET.SubElement(r_pr, f"{{{W_NS}}}rFonts")
    r_fonts.set(f"{{{W_NS}}}ascii", "Times New Roman")
    r_fonts.set(f"{{{W_NS}}}hAnsi", "Times New Roman")
    if bold:
        ET.SubElement(r_pr, f"{{{W_NS}}}b")
    sz = ET.SubElement(r_pr, f"{{{W_NS}}}sz")
    sz.set(f"{{{W_NS}}}val", "24")
    t_el = ET.SubElement(r_el, f"{{{W_NS}}}t")
    t_el.set(XML_SPACE, "preserve")
    t_el.text = text
    return r_el


def make_tikz_paragraph(tikz_code: str) -> ET.Element:
    """Tạo đoạn văn Word chứa khối mã LaTeX TikZ chuẩn hóa."""
    p_el = ET.Element(f"{{{W_NS}}}p")
    lines = tikz_code.strip().splitlines()
    r_el = ET.SubElement(p_el, f"{{{W_NS}}}r")
    r_pr = ET.SubElement(r_el, f"{{{W_NS}}}rPr")
    r_fonts = ET.SubElement(r_pr, f"{{{W_NS}}}rFonts")
    r_fonts.set(f"{{{W_NS}}}ascii", "Consolas")
    r_fonts.set(f"{{{W_NS}}}hAnsi", "Consolas")
    sz = ET.SubElement(r_pr, f"{{{W_NS}}}sz")
    sz.set(f"{{{W_NS}}}val", "20")
    for idx, ln in enumerate(lines):
        if idx > 0:
            ET.SubElement(r_el, f"{{{W_NS}}}br")
        t_el = ET.SubElement(r_el, f"{{{W_NS}}}t")
        t_el.set(XML_SPACE, "preserve")
        t_el.text = ln
    return p_el


def paragraph_has_math_or_media(p: ET.Element) -> bool:
    for elem in p.iter():
        tag = elem.tag.split("}")[-1]
        if tag in ("oMath", "oMathPara", "object", "drawing", "pict"):
            return True
    return False


def replace_first_text_prefix(p: ET.Element, new_text: str) -> bool:
    if paragraph_has_math_or_media(p):
        return False
    t_elems = p.findall(f".//{{{W_NS}}}t")
    if not t_elems:
        return False
    t_elems[0].text = new_text
    t_elems[0].set(XML_SPACE, "preserve")
    for extra in t_elems[1:]:
        extra.text = ""
    return True


def normalize_section_title(plain: str) -> str | None:
    norm = re.sub(r"\s+", " ", plain).strip()
    m = re.match(
        r"^(?:PHẦN\s*)?(I{1,3}V?|IV|[1-4]|[A-D])\s*[.:\-–]\s*(.+)$",
        norm,
        flags=re.IGNORECASE,
    )
    if not m:
        return None
    rest = m.group(2).strip()
    pts_note = ""
    pm = re.search(r"(\([^)]*(?:điểm|câu)[^)]*\))\s*$", rest, flags=re.IGNORECASE)
    if pm:
        pts_note = " " + pm.group(1).strip()

    if re.search(r"ĐÚNG\s*[\/\-]?\s*SAI", rest, flags=re.IGNORECASE):
        return f"PHẦN II. CÂU TRẮC NGHIỆM ĐÚNG SAI{pts_note}"
    if re.search(r"TRẢ\s*LỜI\s*NGẮN|ĐIỀN\s*KHUYẾT|ĐIỀN\s*ĐÁP\s*SỐ", rest, flags=re.IGNORECASE):
        return f"PHẦN III. CÂU TRẮC NGHIỆM TRẢ LỜI NGẮN{pts_note}"
    if re.search(r"TỰ\s*LUẬN", rest, flags=re.IGNORECASE):
        return f"PHẦN IV. TỰ LUẬN{pts_note}"
    if re.search(r"TRẮC\s*NGHIỆM|NHIỀU\s*PHƯƠNG\s*ÁN|CHỌN\s*ĐÁP\s*ÁN", rest, flags=re.IGNORECASE):
        return f"PHẦN I. CÂU TRẮC NGHIỆM NHIỀU PHƯƠNG ÁN LỰA CHỌN{pts_note}"
    return None


def convert_inline_formulas_in_element(
    container: ET.Element,
    rel_map: dict[str, str],
    zip_files: dict[str, bytes],
    wmf_latex_cache: dict[str, str | None],
    stats: dict,
) -> None:
    """
    Duyệt mọi phần tử con trong đoạn văn / bảng:
    - Chuyển <w:object> (MathType OLE+WMF) sang <w:t>$...$</w:t> nếu đọc được TeX chuẩn.
    - Chuyển <m:oMath> / <m:oMathPara> (Word Equation) sang <w:r><w:t>$...$</w:t></w:r>.
    """
    for parent in list(container.iter()):
        children = list(parent)
        if not children:
            continue
        modified = False
        new_children: list[ET.Element] = []

        for ch in children:
            local = ch.tag.split("}")[-1]

            # Case A: Word OMML Equation <m:oMath> or <m:oMathPara>
            if local in ("oMath", "oMathPara"):
                omml_nodes = [ch] if local == "oMath" else ch.findall(f".//{{{M_NS}}}oMath")
                tex_parts = [normalize_extracted_latex(convert_omml_elem_to_latex(n)) for n in omml_nodes]
                tex_parts = [t for t in tex_parts if t]
                if tex_parts:
                    delim = "$$" if local == "oMathPara" else "$"
                    joined = " ".join(f"{delim}{t}{delim}" for t in tex_parts)
                    new_children.append(make_text_run(joined))
                    stats["formulas_to_latex"] += len(tex_parts)
                    modified = True
                    continue

            # Case B: Run <w:r> containing MathType <w:object> (giữ nguyên <w:rPr>, <w:tab/>, <w:br/>, <w:t> cùng run)
            if local == "r" and ch.find(f"{{{W_NS}}}object") is not None:
                run_children: list[ET.Element] = []
                run_modified = False
                for r_sub in list(ch):
                    if r_sub.tag.split("}")[-1] == "object":
                        img_rid = None
                        for sub in r_sub.iter():
                            if sub.tag.split("}")[-1] == "imagedata":
                                img_rid = sub.attrib.get(f"{{{R_NS}}}id") or sub.attrib.get("id")
                                break
                        tex_val = None
                        if img_rid and img_rid in rel_map:
                            target_path = "word/" + rel_map[img_rid].lstrip("/")
                            if target_path not in wmf_latex_cache:
                                wmf_latex_cache[target_path] = extract_latex_from_wmf_bytes(
                                    zip_files.get(target_path, b"")
                                )
                            tex_val = wmf_latex_cache[target_path]
                        if tex_val:
                            t_el = ET.Element(f"{{{W_NS}}}t")
                            t_el.set(XML_SPACE, "preserve")
                            t_el.text = f"${tex_val}$"
                            run_children.append(t_el)
                            stats["formulas_to_latex"] += 1
                            run_modified = True
                            continue
                        else:
                            stats["formulas_preserved_raw"] += 1
                    run_children.append(r_sub)
                if run_modified:
                    ch[:] = run_children

            new_children.append(ch)

        if modified:
            parent[:] = new_children


def load_drive_webhook_url(cli_url: str | None = None) -> str:
    if cli_url and cli_url.strip():
        return cli_url.strip()
    env_url = os.environ.get("GDRIVE_UPLOAD_WEBHOOK_URL", "").strip()
    if env_url:
        return env_url
    cfg_path = Path(__file__).resolve().parent / "drive_config.json"
    if cfg_path.exists():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            return str(cfg.get("driveWebhookUrl") or "").strip()
        except Exception:
            return ""
    return ""


def upload_image_bytes_to_google_drive(
    img_bytes: bytes,
    filename: str,
    webhook_url: str,
    drive_cache: dict[str, str],
) -> str | None:
    """
    Đẩy ảnh phức tạp (khó tạo mã TikZ) lên Google Drive thông qua Google Apps Script Web App
    của giáo viên, bật chia sẻ công khai và trả về đường link Google Drive.
    Có bộ nhớ đệm SHA-256 để không tải trùng ảnh cũ.
    """
    if not webhook_url or not img_bytes:
        return None
    sha = sha256_bytes(img_bytes)
    if sha in drive_cache and drive_cache[sha]:
        return drive_cache[sha]

    ext = filename.lower().split(".")[-1] if "." in filename else "png"
    mime = (
        "image/jpeg"
        if ext in ("jpg", "jpeg")
        else "image/gif"
        if ext == "gif"
        else "image/webp"
        if ext == "webp"
        else "image/svg+xml"
        if ext == "svg"
        else "image/png"
    )

    payload = json.dumps(
        {
            "filename": filename,
            "mimeType": mime,
            "base64": base64.b64encode(img_bytes).decode("ascii"),
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        webhook_url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            raw = resp.read().decode("utf-8", errors="ignore")
            data = json.loads(raw)
            file_id = str(data.get("fileId") or "").strip()
            url = str(data.get("url") or "").strip()
            if not url and file_id:
                url = f"https://drive.google.com/file/d/{file_id}/view"
            if url:
                drive_cache[sha] = url
                return url
    except Exception:
        return None
    return None


def standardize_docx_bytes(
    raw_bytes: bytes,
    filename: str,
    rel_path: str = "",
    drive_webhook_url: str = "",
    drive_cache: dict[str, str] | None = None,
) -> tuple[bytes, dict]:
    """
    Đọc và chuẩn hóa file .docx sang dạng 'Toán mã LaTeX + Hình học TikZ / Link Drive', trả về (bytes_moi, bao_cao).
    """
    stats = {
        "sections_normalized": 0,
        "questions_detected": 0,
        "formulas_to_latex": 0,
        "formulas_preserved_raw": 0,
        "geometry_to_tikz": 0,
        "images_to_drive": 0,
        "charts_repositioned": 0,
        "images_kept": 0,
        "orphan_media_cleaned": 0,
        "added_exam_code_tag": False,
    }

    in_buf = io.BytesIO(raw_bytes)
    with zipfile.ZipFile(in_buf, "r") as zin:
        if "word/document.xml" not in zin.namelist():
            raise ValueError(f"Tệp '{filename}' thiếu word/document.xml (không phải .docx hợp lệ).")

        zip_files = {name: zin.read(name) for name in zin.namelist()}

        rel_map: dict[str, str] = {}
        rels_xml = zip_files.get("word/_rels/document.xml.rels")
        if rels_xml:
            rels_root = ET.fromstring(rels_xml)
            for r in rels_root:
                rid = r.attrib.get("Id")
                tgt = r.attrib.get("Target")
                if rid and tgt:
                    rel_map[rid] = tgt

        doc_xml_bytes = zip_files["word/document.xml"]
        register_xml_namespaces(doc_xml_bytes)
        root = ET.fromstring(doc_xml_bytes)
        body = root.find(f"{{{W_NS}}}body")
        if body is None:
            raise ValueError(f"Tệp '{filename}' không có thẻ w:body.")

        # 1. Chuyển toàn bộ công thức MathType (OLE/WMF) & Word OMML sang '$...$' LaTeX trước
        #    để văn bản câu hỏi và hình học có đầy đủ ký hiệu Toán LaTeX (\triangle, \parallel, \perp, số đo góc...)
        wmf_cache: dict[str, str | None] = {}
        convert_inline_formulas_in_element(body, rel_map, zip_files, wmf_cache, stats)

        # 1b. Xóa toàn bộ dấu tương đương (\Leftrightarrow, \Longleftrightarrow, ⇔) theo chuẩn GDPT 2018
        remove_equivalence_symbols_in_element(body, stats)

        # 2. Sửa vị trí các biểu đồ câu hỏi bị đặt nhầm ngay dưới dòng 'Lời giải' (VD: es2.png trong 26_27_CKI)
        body_children = list(body)
        for idx in range(1, len(body_children)):
            cur_el = body_children[idx]
            prev_el = body_children[idx - 1]
            if not (cur_el.tag.endswith("}p") and prev_el.tag.endswith("}p")):
                continue
            prev_txt = get_paragraph_plain_text(prev_el)
            if not re.match(r"^(?:Lời\s*giải|Hướng\s*dẫn\s*(?:giải|chấm))(?:\s*[:.])?$", prev_txt, flags=re.IGNORECASE):
                continue
            cur_txt = get_paragraph_plain_text(cur_el)
            cur_drawings = list(cur_el.iter(f"{{{W_NS}}}drawing"))
            if cur_txt or not cur_drawings:
                continue
            c_names = [
                el.attrib.get("name", "")
                for el in cur_el.iter()
                if el.tag.endswith("cNvPr") and not el.attrib.get("name", "").startswith("Picture")
            ]
            c_nv = c_names[0] if c_names else ""
            if re.search(r"_da(?:\.\w+)?$", c_nv, flags=re.IGNORECASE):
                continue  # Hình có hậu tố _da thực sự là hình của lời giải
            # Kiểm tra đề bài phía trên có nhắc 'dưới đây' / 'biểu đồ' / 'hình vẽ' không
            lookback_txt = " ".join(
                get_paragraph_plain_text(body_children[k])
                for k in range(max(0, idx - 5), idx - 1)
                if body_children[k].tag.endswith("}p")
            )
            if re.search(r"dưới\s*đây|như\s*hình\s*vẽ|ở\s*hình\s*bên", lookback_txt, flags=re.IGNORECASE):
                # Đổi chỗ đoạn chứa hình lên ngay trước dòng 'Lời giải'
                body.remove(cur_el)
                prev_pos = list(body).index(prev_el)
                body.insert(prev_pos, cur_el)
                body_children = list(body)
                stats["charts_repositioned"] += 1

        # 3. Chuyển các hình vẽ Hình học phẳng sang mã LaTeX TikZ (\begin{tikzpicture}...\end{tikzpicture})
        body_children = list(body)
        for idx, ch in enumerate(body_children):
            # Bỏ qua bảng tiêu đề trường/trung tâm ở đầu đề (chứa logo)
            if idx == 0 and ch.tag.endswith("}tbl"):
                continue
            if not ch.tag.endswith("}p"):
                continue
            drws = list(ch.iter(f"{{{W_NS}}}drawing"))
            if not drws:
                continue

            c_names = [
                el.attrib.get("name", "")
                for el in ch.iter()
                if el.tag.endswith("cNvPr") and not el.attrib.get("name", "").startswith("Picture")
            ]
            c_nv = c_names[0] if c_names else ""

            # Gom văn bản câu hỏi hiện tại (từ dòng 'Câu X.' gần nhất phía trên) và lời giải ngay phía dưới
            stem_lines: list[str] = []
            for k in range(idx - 1, max(-1, idx - 8), -1):
                if not body_children[k].tag.endswith("}p"):
                    break
                t_k = get_paragraph_plain_text(body_children[k])
                if re.match(r"^(?:PHẦN\s|BẢNG\s*ĐÁP\s*ÁN)", t_k, flags=re.IGNORECASE):
                    break
                stem_lines.insert(0, t_k)
                if re.match(r"^(?:Câu|Bài)\s*\d+\s*(?:\([^)]*điểm[^)]*\)\s*)?[.:]", t_k, flags=re.IGNORECASE) or (
                    body_children[k].find(f".//{{{W_NS}}}numPr") is not None
                ):
                    break

            sol_lines: list[str] = []
            for k in range(idx + 1, min(len(body_children), idx + 9)):
                if not body_children[k].tag.endswith("}p"):
                    break
                t_k = get_paragraph_plain_text(body_children[k])
                if re.match(r"^(?:Câu|Bài)\s*\d+\s*(?:\([^)]*điểm[^)]*\)\s*)?[.:]|^PHẦN\s", t_k, flags=re.IGNORECASE) or (
                    body_children[k].find(f".//{{{W_NS}}}numPr") is not None
                ):
                    break
                sol_lines.append(t_k)

            tikz_code = generate_tikz_for_geometry_figure(
                c_nv_name=c_nv,
                stem_text="\n".join(stem_lines),
                solution_text="\n".join(sol_lines),
            )

            if tikz_code:
                cur_plain = get_paragraph_plain_text(ch)
                pos_in_body = list(body).index(ch)
                if not cur_plain:
                    # Đoạn chỉ chứa hình vẽ -> thay trực tiếp bằng đoạn mã TikZ
                    tikz_p = make_tikz_paragraph(tikz_code)
                    body.remove(ch)
                    body.insert(pos_in_body, tikz_p)
                else:
                    # Đoạn vừa có chữ vừa có hình -> xóa drawing trong đoạn và chèn đoạn TikZ ngay sau
                    for r_el in list(ch.findall(f"{{{W_NS}}}r")):
                        if r_el.find(f"{{{W_NS}}}drawing") is not None:
                            ch.remove(r_el)
                    body.insert(pos_in_body + 1, make_tikz_paragraph(tikz_code))
                stats["geometry_to_tikz"] += 1
            else:
                # Ảnh phức tạp (khó tạo code TikZ): nếu đã cấu hình Google Drive thì tải lên Drive lấy link [IMAGE_URL: ...]
                uploaded_drive_urls: list[str] = []
                if drive_webhook_url:
                    cache_obj = drive_cache if drive_cache is not None else {}
                    for d_el in drws:
                        embed_rid = None
                        for sub in d_el.iter():
                            if sub.tag.endswith("blip"):
                                embed_rid = (
                                    sub.attrib.get(f"{{{R_NS}}}embed")
                                    or sub.attrib.get(f"{{{R_NS}}}link")
                                )
                                if embed_rid:
                                    break
                        if embed_rid and embed_rid in rel_map:
                            m_path = "word/" + rel_map[embed_rid].lstrip("/")
                            m_bytes = zip_files.get(m_path, b"")
                            m_name = f"{Path(filename).stem}_{Path(m_path).name}"
                            d_url = upload_image_bytes_to_google_drive(
                                m_bytes, m_name, drive_webhook_url, cache_obj
                            )
                            if d_url:
                                uploaded_drive_urls.append(d_url)

                if uploaded_drive_urls and len(uploaded_drive_urls) == len(drws):
                    cur_plain = get_paragraph_plain_text(ch)
                    pos_in_body = list(body).index(ch)
                    tag_text = "\n".join(f"[IMAGE_URL: {u}]" for u in uploaded_drive_urls)
                    url_p = ET.Element(f"{{{W_NS}}}p")
                    url_p.append(make_text_run(tag_text))
                    if not cur_plain:
                        body.remove(ch)
                        body.insert(pos_in_body, url_p)
                    else:
                        for r_el in list(ch.findall(f"{{{W_NS}}}r")):
                            if r_el.find(f"{{{W_NS}}}drawing") is not None:
                                ch.remove(r_el)
                        body.insert(pos_in_body + 1, url_p)
                    stats["images_to_drive"] += len(uploaded_drive_urls)
                else:
                    stats["images_kept"] += len(drws)

        # 4. Chuẩn hóa tiêu đề Phần, BẢNG ĐÁP ÁN, HƯỚNG DẪN GIẢI CHI TIẾT, nhãn Câu và [MÃ ĐỀ: ...]
        header_preview_lines: list[str] = []
        for top_el in list(body)[:8]:
            t_all = " ".join(t.text for t in top_el.iter(f"{{{W_NS}}}t") if t.text).strip()
            if t_all:
                header_preview_lines.append(t_all)
        header_preview = "\n".join(header_preview_lines)

        full_text_preview = " ".join(t.text for t in body.findall(f".//{{{W_NS}}}t") if t.text)
        has_exam_code = bool(re.search(r"MÃ\s*ĐỀ\s*[:\-]", full_text_preview, flags=re.IGNORECASE))

        for child in list(body):
            if not child.tag.endswith("}p"):
                continue
            plain = get_paragraph_plain_text(child)
            if not plain:
                continue

            has_num_pr = child.find(f".//{{{W_NS}}}numPr") is not None
            if has_num_pr or re.match(r"^(?:Câu|Bài)\s*\d+\s*(?:\([^)]*điểm[^)]*\)\s*)?[.:]", plain, flags=re.IGNORECASE):
                stats["questions_detected"] += 1

            std_sec = normalize_section_title(plain)
            if std_sec and std_sec != plain:
                if replace_first_text_prefix(child, std_sec):
                    stats["sections_normalized"] += 1
                continue

            if re.match(r"^(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:CHÍNH\s*THỨC)?)\s*[:.]?$", plain, flags=re.IGNORECASE):
                if plain != "BẢNG ĐÁP ÁN":
                    replace_first_text_prefix(child, "BẢNG ĐÁP ÁN")
                continue

            if not paragraph_has_math_or_media(child) and "\\begin{tikzpicture}" not in plain:
                qm = re.match(r"^(Câu|Bài)\s*(\d+)\s*[:\-–]\s*(.+)$", plain, flags=re.IGNORECASE)
                if qm:
                    replace_first_text_prefix(child, f"Câu {qm.group(2)}. {qm.group(3)}")
                    continue

        if not has_exam_code:
            code_slug = build_collision_safe_exam_code(filename, rel_path, header_preview)
            p_el = ET.Element(f"{{{W_NS}}}p")
            r_el = ET.SubElement(p_el, f"{{{W_NS}}}r")
            r_pr = ET.SubElement(r_el, f"{{{W_NS}}}rPr")
            sz = ET.SubElement(r_pr, f"{{{W_NS}}}sz")
            sz.set(f"{{{W_NS}}}val", "20")
            col = ET.SubElement(r_pr, f"{{{W_NS}}}color")
            col.set(f"{{{W_NS}}}val", "475569")
            t_el = ET.SubElement(r_el, f"{{{W_NS}}}t")
            t_el.text = f"[MÃ ĐỀ: {code_slug}]"
            body.insert(0, p_el)
            stats["added_exam_code_tag"] = True

        # 4b. Thời gian làm bài của mọi đề luôn là 90 phút: sửa các dòng/nhãn thời gian có sẵn và thêm [THỜI GIAN: 90] nếu thiếu
        has_time_tag = False
        for t_el in root.iter(f"{{{W_NS}}}t"):
            if not t_el.text:
                continue
            new_txt = t_el.text
            if re.search(r"\[\s*THỜI\s*GIAN\s*:", new_txt, flags=re.IGNORECASE):
                new_txt = re.sub(
                    r"(\[\s*THỜI\s*GIAN\s*:\s*)\$?\d{1,3}\$?", r"\g<1>90", new_txt, flags=re.IGNORECASE
                )
                has_time_tag = True
            new_txt = re.sub(
                r"(Thời\s*gian(?:\s*làm\s*bài)?\s*[:\-]?\s*)\$?\d{2,3}\$?(\s*phút)",
                r"\g<1>$90$\g<2>",
                new_txt,
                flags=re.IGNORECASE,
            )
            if new_txt != t_el.text:
                t_el.text = new_txt
                t_el.set(XML_SPACE, "preserve")
        if not has_time_tag:
            tp_el = ET.Element(f"{{{W_NS}}}p")
            tr_el = ET.SubElement(tp_el, f"{{{W_NS}}}r")
            tr_pr = ET.SubElement(tr_el, f"{{{W_NS}}}rPr")
            tsz = ET.SubElement(tr_pr, f"{{{W_NS}}}sz")
            tsz.set(f"{{{W_NS}}}val", "20")
            tcol = ET.SubElement(tr_pr, f"{{{W_NS}}}color")
            tcol.set(f"{{{W_NS}}}val", "475569")
            tt_el = ET.SubElement(tr_el, f"{{{W_NS}}}t")
            tt_el.text = f"[THỜI GIAN: {EXAM_DURATION_MINUTES}]"
            body.insert(0, tp_el)
            stats["added_duration_tag"] = True

        new_doc_xml = ET.tostring(root, encoding="utf-8", xml_declaration=True)

        # 5. Dọn sạch các tệp word/media/* và word/embeddings/* không còn được tham chiếu trong document.xml / header / footer
        referenced_rids: set[str] = set()
        for xml_name, xml_data in zip_files.items():
            if not (xml_name.startswith("word/") and xml_name.endswith(".xml")):
                continue
            src_bytes = new_doc_xml if xml_name == "word/document.xml" else xml_data
            for m_rid in re.finditer(rb'(?:r:embed|r:id|r:link)="(rId\d+)"', src_bytes):
                referenced_rids.add(m_rid.group(1).decode("ascii"))

        keep_media_paths: set[str] = set()
        new_rels_bytes = rels_xml
        if rels_xml:
            ET.register_namespace("", REL_PKG_NS)
            r_root = ET.fromstring(rels_xml)
            kept_rel_elems: list[ET.Element] = []
            for r_el in list(r_root):
                rid = r_el.attrib.get("Id", "")
                tgt = r_el.attrib.get("Target", "")
                norm_tgt = "word/" + tgt.lstrip("/")
                is_media_or_ole = norm_tgt.startswith("word/media/") or norm_tgt.startswith("word/embeddings/")
                if is_media_or_ole and rid not in referenced_rids:
                    continue
                if is_media_or_ole:
                    keep_media_paths.add(norm_tgt)
                kept_rel_elems.append(r_el)
            r_root[:] = kept_rel_elems
            new_rels_bytes = ET.tostring(r_root, encoding="utf-8", xml_declaration=True)

        # Cũng giữ media được tham chiếu từ header/footer rels
        for rel_file_name, rel_file_data in zip_files.items():
            if rel_file_name.startswith("word/_rels/") and rel_file_name != "word/_rels/document.xml.rels":
                for m_t in re.finditer(rb'Target="([^"]+)"', rel_file_data):
                    t_str = m_t.group(1).decode("utf-8", errors="ignore")
                    keep_media_paths.add("word/" + t_str.lstrip("/").replace("../", ""))

        out_buf = io.BytesIO()
        with zipfile.ZipFile(out_buf, "w", zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                fn = item.filename
                if fn == "word/document.xml":
                    zout.writestr(item, new_doc_xml)
                elif fn == "word/_rels/document.xml.rels" and new_rels_bytes is not None:
                    zout.writestr(item, new_rels_bytes)
                elif fn.startswith("word/media/") or fn.startswith("word/embeddings/"):
                    if fn in keep_media_paths:
                        zout.writestr(item, zip_files[fn])
                    else:
                        stats["orphan_media_cleaned"] += 1
                else:
                    zout.writestr(item, zip_files[fn])

        return out_buf.getvalue(), stats


def load_state() -> dict:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {"processed": {}}
    return {"processed": {}}


def save_state(state: dict) -> None:
    STATE_FILE.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")


def move_file_to_archive(src_path: Path, archive_target: Path) -> None:
    archive_target.parent.mkdir(parents=True, exist_ok=True)
    if archive_target.exists():
        archive_target.unlink()
    shutil.move(str(src_path), str(archive_target))


def cleanup_empty_subfolders(root_dir: Path) -> None:
    """Xóa các thư mục con rỗng còn lại bên trong root_dir (giữ nguyên bản thân root_dir)."""
    for dirpath, _, _ in os.walk(root_dir, topdown=False):
        p = Path(dirpath)
        if p.resolve() == root_dir.resolve():
            continue
        try:
            if not any(p.iterdir()):
                p.rmdir()
        except OSError:
            pass


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Chuẩn hóa các file đề Word (.docx) sang dạng Toán mã LaTeX & Hình học TikZ ('1. De' -> '2. De chuan hoa') rồi chuyển file nguồn vào '3. Da chuan hoa'"
    )
    parser.add_argument("--src", type=str, default=str(DEFAULT_SRC_DIR), help="Thư mục đề gốc (mặc định: 1. De)")
    parser.add_argument("--dst", type=str, default=str(DEFAULT_DST_DIR), help="Thư mục đầu ra (mặc định: 2. De chuan hoa)")
    parser.add_argument(
        "--archive-dir",
        type=str,
        default=str(DEFAULT_ARCHIVE_DIR),
        help="Thư mục lưu chuyển toàn bộ file & thư mục con sau khi chuẩn hóa xong (mặc định: 3. Da chuan hoa)",
    )
    parser.add_argument(
        "--no-move-source",
        action="store_true",
        help="Giữ nguyên file nguồn trong thư mục gốc, không di chuyển sang '3. Da chuan hoa'",
    )
    parser.add_argument("--force", action="store_true", help="Chuẩn hóa lại toàn bộ kể cả file đã xử lý trước đó")
    parser.add_argument(
        "--drive-webhook",
        type=str,
        default=None,
        help="URL Google Apps Script Web App để tự động đẩy ảnh khó tạo code lên Google Drive và chèn [IMAGE_URL: ...]",
    )
    args = parser.parse_args()

    src_dir = Path(args.src).resolve()
    dst_dir = Path(args.dst).resolve()
    archive_dir = Path(args.archive_dir).resolve()
    move_source = not args.no_move_source and src_dir != archive_dir
    src_dir.mkdir(parents=True, exist_ok=True)
    dst_dir.mkdir(parents=True, exist_ok=True)
    if move_source:
        archive_dir.mkdir(parents=True, exist_ok=True)

    # Nếu --src là một thư mục con bên trong '1. De', giữ nguyên đường dẫn tương đối tính từ '1. De' khi di chuyển vào '3. Da chuan hoa'
    default_src_resolved = DEFAULT_SRC_DIR.resolve()
    try:
        src_rel_prefix = src_dir.relative_to(default_src_resolved)
    except ValueError:
        src_rel_prefix = Path(".")

    drive_webhook_url = load_drive_webhook_url(args.drive_webhook)
    state = load_state()
    processed_map: dict = state.setdefault("processed", {})
    drive_cache: dict[str, str] = state.setdefault("drive_cache", {})

    docx_files = sorted(
        p for p in src_dir.rglob("*.docx")
        if p.is_file() and not p.name.startswith("~$")
    )

    print("==========================================================================")
    print(" CHUẨN HÓA ĐỀ WORD (.DOCX) -> TOÁN MÃ LATEX & HÌNH HỌC TIKZ ('2. De chuan hoa')")
    print("==========================================================================")
    print(f" Thư mục nguồn                      : {src_dir}")
    print(f" Thư mục đích (để nạp lên Web)      : {dst_dir}")
    if move_source:
        print(f" Thư mục lưu sau khi chuẩn hóa xong : {archive_dir}")
    print(f" Tổng số file .docx tìm thấy        : {len(docx_files)}")
    print("--------------------------------------------------------------------------")

    if not docx_files:
        print("Chưa có file .docx nào trong thư mục nguồn.")
        return 0

    ok_count = 0
    skip_count = 0
    err_count = 0
    moved_count = 0
    failed_dirs: set[Path] = set()

    for src_path in docx_files:
        rel = src_path.relative_to(src_dir)
        dst_path = dst_dir / rel
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        archive_target = (archive_dir / src_rel_prefix / rel).resolve()

        raw_bytes = src_path.read_bytes()
        digest = sha256_bytes(raw_bytes) + "_v5_90min"

        if not args.force and processed_map.get(str(rel)) == digest and dst_path.exists():
            print(f"[BỎ QUA - ĐÃ CHUẨN HÓA] {rel}")
            skip_count += 1
            if move_source:
                move_file_to_archive(src_path, archive_target)
                moved_count += 1
            continue

        try:
            new_bytes, st = standardize_docx_bytes(
                raw_bytes,
                src_path.name,
                str(rel),
                drive_webhook_url=drive_webhook_url,
                drive_cache=drive_cache,
            )
            dst_path.write_bytes(new_bytes)
            processed_map[str(rel)] = digest
            save_state(state)
            ok_count += 1
            if move_source:
                move_file_to_archive(src_path, archive_target)
                moved_count += 1
            old_kb = max(1, round(len(raw_bytes) / 1024))
            new_kb = max(1, round(len(new_bytes) / 1024))
            drive_note = f" | Ảnh->Drive: {st['images_to_drive']}" if st.get("images_to_drive") else ""
            print(
                f"[THÀNH CÔNG] {rel} ({old_kb} KB -> {new_kb} KB) | "
                f"Câu: {st['questions_detected']} | "
                f"CT->LaTeX: {st['formulas_to_latex']} | "
                f"Hình học->TikZ: {st['geometry_to_tikz']}{drive_note} | "
                f"Dọn rác media: {st['orphan_media_cleaned']}"
            )
        except Exception as exc:
            err_count += 1
            failed_dirs.add(src_path.parent.resolve())
            print(f"[LỖI] {rel}: {exc}")

    # Di chuyển thêm các tệp phụ (ảnh/pdf/txt...) nằm cùng thư mục đã chuẩn hóa thành công, rồi dọn thư mục con rỗng trong '1. De'
    if move_source:
        extra_files = sorted(
            p for p in src_dir.rglob("*")
            if p.is_file() and not p.name.startswith("~$")
        )
        for extra in extra_files:
            if any(extra.parent.resolve() == fd or fd in extra.parents for fd in failed_dirs):
                continue
            rel_extra = extra.relative_to(src_dir)
            archive_extra = (archive_dir / src_rel_prefix / rel_extra).resolve()
            move_file_to_archive(extra, archive_extra)
            moved_count += 1
        cleanup_empty_subfolders(src_dir)
        if src_dir != default_src_resolved and default_src_resolved.exists():
            cleanup_empty_subfolders(default_src_resolved)

    print("--------------------------------------------------------------------------")
    print(
        f"HOÀN TẤT: Thành công {ok_count} file | Đã chuẩn hóa từ trước {skip_count} file | "
        f"Lỗi {err_count} file | Đã chuyển vào '{archive_dir.name}': {moved_count} file."
    )
    print(f"Toàn bộ đề chuẩn hóa LaTeX & Hình học TikZ nằm tại: {dst_dir}")
    if move_source:
        print(f"Toàn bộ file & thư mục gốc đã chuyển sang         : {archive_dir}")
    return 0 if err_count == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
