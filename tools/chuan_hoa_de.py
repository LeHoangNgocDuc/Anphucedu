#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CHƯƠNG TRÌNH CHUẨN HÓA ĐỀ WORD (.DOCX) TỪ THƯ MỤC '1. De' SANG '2. De chuan hoa'
- Đọc toàn bộ file .docx trong thư mục '1. De' (tuyệt đối KHÔNG sửa hay xóa file gốc trong '1. De').
- Giữ nguyên 100% công thức MathType (OLE/WMF), Word Equation (OMML), hình vẽ, bảng biểu và số liệu.
- Chuẩn hóa các tiêu đề Phần (PHẦN I / II / III / IV), nhãn Câu, nhãn phương án và thẻ [MÃ ĐỀ: ...] nếu thiếu.
- Xuất file đã chuẩn hóa sang thư mục '2. De chuan hoa' để sẵn sàng nạp lên Website Ngân hàng đề.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import shutil
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DEFAULT_SRC_DIR = PROJECT_ROOT / "1. De"
DEFAULT_DST_DIR = PROJECT_ROOT / "2. De chuan hoa"
STATE_FILE = SCRIPT_DIR / ".chuan_hoa_state.json"

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
M_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def slugify_exam_code(filename: str) -> str:
    stem = Path(filename).stem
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
    out = []
    for ch in stem.lower():
        out.append(replacements.get(ch, ch))
    s = re.sub(r"[^a-zA-Z0-9_-]+", "_", "".join(out)).strip("_")
    return (s or "DE_TOAN")[:48].upper()


def register_xml_namespaces(xml_bytes: bytes) -> None:
    text = xml_bytes[:4000].decode("utf-8", errors="ignore")
    for prefix, uri in re.findall(r'xmlns:([A-Za-z0-9_]+)="([^"]+)"', text):
        ET.register_namespace(prefix, uri)
    ET.register_namespace("w", W_NS)
    ET.register_namespace("m", M_NS)


def get_paragraph_plain_text(p: ET.Element) -> str:
    parts: list[str] = []
    for elem in p.iter():
        tag = elem.tag.split("}")[-1]
        if tag == "t" and elem.text:
            parts.append(elem.text)
        elif tag == "tab":
            parts.append("\t")
    return "".join(parts).strip()


def paragraph_has_math_or_media(p: ET.Element) -> bool:
    for elem in p.iter():
        tag = elem.tag.split("}")[-1]
        if tag in ("oMath", "oMathPara", "object", "drawing", "pict"):
            return True
    return False


def replace_first_text_prefix(p: ET.Element, new_text: str) -> bool:
    """
    Chỉ thay text của paragraph thuần chữ (không chứa công thức/hình vẽ)
    để bảo toàn tuyệt đối định dạng, công thức và hình ảnh.
    """
    if paragraph_has_math_or_media(p):
        return False
    t_elems = p.findall(f".//{{{W_NS}}}t")
    if not t_elems:
        return False
    t_elems[0].text = new_text
    t_elems[0].set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    for extra in t_elems[1:]:
        extra.text = ""
    return True


def normalize_section_title(plain: str) -> str | None:
    """
    Chuẩn hóa tiêu đề các phần I, II, III, IV về đúng mẫu chuẩn của Ngân hàng đề,
    giữ nguyên phần ghi chú điểm (...) ở cuối nếu có.
    """
    norm = re.sub(r"\s+", " ", plain).strip()
    # Match: "PHẦN 1...", "Phần I...", "I. TRẮC NGHIỆM...", "PHẦN A. TRẮC NGHIỆM..."
    m = re.match(
        r"^(?:PHẦN\s*)?(I{1,3}V?|IV|[1-4]|[A-D])\s*[.:\-–]\s*(.+)$",
        norm,
        flags=re.IGNORECASE,
    )
    if not m:
        return None
    rest = m.group(2).strip()
    # Extract trailing note like "(3,0 điểm – Mỗi câu...)" or "(12 câu)"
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


def standardize_docx_bytes(raw_bytes: bytes, filename: str) -> tuple[bytes, dict]:
    """
    Đọc và chuẩn hóa file .docx trong bộ nhớ, trả về (bytes_moi, bao_cao).
    """
    stats = {
        "sections_normalized": 0,
        "questions_detected": 0,
        "formulas_preserved": 0,
        "images_preserved": 0,
        "added_exam_code_tag": False,
    }

    in_buf = io.BytesIO(raw_bytes)
    with zipfile.ZipFile(in_buf, "r") as zin:
        if "word/document.xml" not in zin.namelist():
            raise ValueError(f"Tệp '{filename}' thiếu word/document.xml (không phải .docx hợp lệ).")

        doc_xml_bytes = zin.read("word/document.xml")
        register_xml_namespaces(doc_xml_bytes)
        root = ET.fromstring(doc_xml_bytes)
        body = root.find(f"{{{W_NS}}}body")
        if body is None:
            raise ValueError(f"Tệp '{filename}' không có thẻ w:body.")

        # Đếm bảo toàn công thức & hình vẽ
        for elem in body.iter():
            local = elem.tag.split("}")[-1]
            if local in ("oMath", "object"):
                stats["formulas_preserved"] += 1
            elif local in ("blip", "imagedata"):
                stats["images_preserved"] += 1

        # Kiểm tra xem đề đã có MÃ ĐỀ chưa
        full_text_preview = " ".join(
            t.text for t in body.findall(f".//{{{W_NS}}}t") if t.text
        )
        has_exam_code = bool(re.search(r"MÃ\s*ĐỀ\s*[:\-]", full_text_preview, flags=re.IGNORECASE))

        for child in list(body):
            local = child.tag.split("}")[-1]
            if local != "p":
                continue

            plain = get_paragraph_plain_text(child)
            if not plain:
                continue

            # Đếm câu hỏi
            has_num_pr = child.find(f".//{{{W_NS}}}numPr") is not None
            if has_num_pr or re.match(r"^(?:Câu|Bài)\s*\d+\s*[.:]", plain, flags=re.IGNORECASE):
                stats["questions_detected"] += 1

            # 1. Chuẩn hóa tiêu đề Phần
            std_sec = normalize_section_title(plain)
            if std_sec and std_sec != plain:
                if replace_first_text_prefix(child, std_sec):
                    stats["sections_normalized"] += 1
                continue

            # 2. Chuẩn hóa dòng 'BẢNG ĐÁP ÁN'
            if re.match(r"^(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:CHÍNH\s*THỨC)?)\s*[:.]?$", plain, flags=re.IGNORECASE):
                if plain != "BẢNG ĐÁP ÁN":
                    replace_first_text_prefix(child, "BẢNG ĐÁP ÁN")
                continue

            # 3. Chuẩn hóa dấu câu sau "Câu 1:" -> "Câu 1."
            if not paragraph_has_math_or_media(child):
                qm = re.match(r"^(Câu|Bài)\s*(\d+)\s*[:\-–]\s*(.+)$", plain, flags=re.IGNORECASE)
                if qm:
                    new_q = f"Câu {qm.group(2)}. {qm.group(3)}"
                    replace_first_text_prefix(child, new_q)
                    continue

        # Nếu đề chưa có thẻ [MÃ ĐỀ: ...], chèn nhẹ 1 dòng nhận diện ở đầu body
        if not has_exam_code:
            code_slug = slugify_exam_code(filename)
            p_el = ET.Element(f"{{{W_NS}}}p")
            r_el = ET.SubElement(p_el, f"{{{W_NS}}}r")
            rPr = ET.SubElement(r_el, f"{{{W_NS}}}rPr")
            sz = ET.SubElement(rPr, f"{{{W_NS}}}sz")
            sz.set(f"{{{W_NS}}}val", "20")
            col = ET.SubElement(rPr, f"{{{W_NS}}}color")
            col.set(f"{{{W_NS}}}val", "475569")
            t_el = ET.SubElement(r_el, f"{{{W_NS}}}t")
            t_el.text = f"[MÃ ĐỀ: {code_slug}]"
            body.insert(0, p_el)
            stats["added_exam_code_tag"] = True

        new_doc_xml = ET.tostring(root, encoding="utf-8", xml_declaration=True)

        out_buf = io.BytesIO()
        with zipfile.ZipFile(out_buf, "w", zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                if item.filename == "word/document.xml":
                    zout.writestr(item, new_doc_xml)
                else:
                    zout.writestr(item, zin.read(item.filename))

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


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Chuẩn hóa các file đề Word (.docx) từ '1. De' sang '2. De chuan hoa'"
    )
    parser.add_argument("--src", type=str, default=str(DEFAULT_SRC_DIR), help="Thư mục đề gốc (mặc định: 1. De)")
    parser.add_argument("--dst", type=str, default=str(DEFAULT_DST_DIR), help="Thư mục đầu ra (mặc định: 2. De chuan hoa)")
    parser.add_argument("--force", action="store_true", help="Chuẩn hóa lại toàn bộ kể cả file đã xử lý trước đó")
    args = parser.parse_args()

    src_dir = Path(args.src).resolve()
    dst_dir = Path(args.dst).resolve()
    src_dir.mkdir(parents=True, exist_ok=True)
    dst_dir.mkdir(parents=True, exist_ok=True)

    state = load_state()
    processed_map: dict = state.setdefault("processed", {})

    docx_files = sorted(
        p for p in src_dir.rglob("*.docx")
        if p.is_file() and not p.name.startswith("~$")
    )

    print("============================================================")
    print(" CHUẨN HÓA ĐỀ WORD (.DOCX) -> ĐƯA SANG '2. De chuan hoa'")
    print("============================================================")
    print(f" Thư mục nguồn (giữ nguyên file gốc): {src_dir}")
    print(f" Thư mục đích (đã chuẩn hóa)        : {dst_dir}")
    print(f" Tổng số file .docx tìm thấy        : {len(docx_files)}")
    print("------------------------------------------------------------")

    if not docx_files:
        print("Chưa có file .docx nào trong thư mục '1. De'.")
        print("Thầy hãy chép các file đề Word vào thư mục '1. De' rồi chạy lại nhé.")
        return 0

    ok_count = 0
    skip_count = 0
    err_count = 0

    for src_path in docx_files:
        rel = src_path.relative_to(src_dir)
        dst_path = dst_dir / rel
        dst_path.parent.mkdir(parents=True, exist_ok=True)

        raw_bytes = src_path.read_bytes()
        digest = sha256_bytes(raw_bytes)

        if not args.force and processed_map.get(str(rel)) == digest and dst_path.exists():
            print(f"[BỎ QUA - ĐÃ CÓ] {rel}")
            skip_count += 1
            continue

        try:
            std_bytes, stats = standardize_docx_bytes(raw_bytes, src_path.name)
            dst_path.write_bytes(std_bytes)
            processed_map[str(rel)] = digest
            save_state(state)
            ok_count += 1
            print(
                f"[THÀNH CÔNG] {rel} -> {dst_path.name} "
                f"(Câu: {stats['questions_detected']}, Công thức giữ nguyên: {stats['formulas_preserved']}, "
                f"Hình giữ nguyên: {stats['images_preserved']}, Chuẩn hóa phần: {stats['sections_normalized']})"
            )
        except Exception as exc:
            err_count += 1
            print(f"[LỖI] {rel}: {exc}")

    print("------------------------------------------------------------")
    print(f" HOÀN TẤT: Thành công {ok_count} | Đã có sẵn {skip_count} | Lỗi {err_count}")
    print("============================================================")
    return 0 if err_count == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
