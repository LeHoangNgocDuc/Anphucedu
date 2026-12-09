#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CHƯƠNG TRÌNH ĐỒNG BỘ THƯ MỤC ĐỀ WORD (.DOCX) LÊN WEBSITE NGÂN HÀNG ĐỀ (VERCEL / MÁY CHỦ)
- Không cần cài thêm thư viện ngoài (chỉ dùng thư viện chuẩn của Python 3).
- Cho phép giáo viên chọn thư mục theo dõi trong lần chạy đầu tiên (hộp thoại chọn thư mục hoặc nhập đường dẫn).
- Đợi Microsoft Word lưu xong hoàn toàn (bỏ qua file tạm ~$, kiểm tra kích thước & thời gian ghi ổn định).
- Gửi file qua kết nối xác thực Bearer FOLDER_SYNC_TOKEN.
- Ghi nhớ mã băm SHA-256 để không nạp trùng cùng một nội dung; tự động nạp phiên bản mới khi giáo viên cập nhật đề.
- Tuyệt đối KHÔNG xóa hoặc di chuyển file gốc của giáo viên; chỉ sao chép/ghi báo cáo vào DA_NHAP và LOI_CAN_XU_LY.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
CONFIG_PATH = SCRIPT_DIR / "sync_config.local.json"
STATE_PATH = SCRIPT_DIR / ".sync_state.json"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def is_file_ready_for_read(path: Path, settle_seconds: float = 1.2) -> bool:
    """Đảm bảo file .docx đã được Word ghi xong và không còn bị khóa."""
    if not path.exists() or not path.is_file():
        return False
    if path.name.startswith("~$"):
        return False
    # Kiểm tra file khóa tạm ~$ tương ứng của Microsoft Word
    lock_name_1 = f"~${path.name[2:]}" if len(path.name) > 2 else f"~${path.name}"
    lock_name_2 = f"~${path.name}"
    if (path.parent / lock_name_1).exists() or (path.parent / lock_name_2).exists():
        return False

    try:
        st1 = path.stat()
        if st1.st_size <= 0:
            return False
        time.sleep(settle_seconds)
        st2 = path.stat()
        if st1.st_size != st2.st_size or st1.st_mtime_ns != st2.st_mtime_ns:
            return False
        # Thử mở đọc độc quyền kiểm tra quyền truy cập
        with path.open("rb") as f:
            head = f.read(4)
            if len(head) == 0:
                return False
        return True
    except OSError:
        return False


def choose_folder_interactive(default_root: Path) -> Path:
    print("\n============================================================")
    print(" CÀI ĐẶT LẦN ĐẦU — CHƯƠNG TRÌNH ĐỒNG BỘ NGÂN HÀNG ĐỀ TOÁN")
    print("============================================================")
    print(f"Thư mục mặc định gợi ý: {default_root}")
    use_gui = input("Nhấn Enter để dùng thư mục mặc định, hoặc gõ 'c' để mở cửa sổ chọn thư mục khác: ").strip().lower()
    if use_gui == "c":
        try:
            import tkinter as tk
            from tkinter import filedialog

            root = tk.Tk()
            root.withdraw()
            selected = filedialog.askdirectory(
                title="Chọn thư mục gốc NGAN_HANG_DE (hoặc thư mục chứa đề Word)",
                initialdir=str(PROJECT_ROOT),
            )
            root.destroy()
            if selected:
                return Path(selected).resolve()
        except Exception:
            custom = input("Nhập đường dẫn thư mục cần theo dõi: ").strip().strip('"')
            if custom:
                return Path(custom).resolve()
    return default_root.resolve()


def ensure_folder_structure(base_dir: Path) -> tuple[Path, Path, Path]:
    """
    Nếu giáo viên chọn trực tiếp thư mục CHO_NHAP hoặc '2. De chuan hoa' thì theo dõi trực tiếp thư mục đó;
    nếu chọn thư mục cha (ví dụ NGAN_HANG_DE) thì tạo đủ 3 thư mục con CHO_NHAP, DA_NHAP, LOI_CAN_XU_LY bên trong.
    """
    norm_name = base_dir.name.lower()
    if norm_name == "cho_nhap":
        cho_nhap = base_dir
        parent = base_dir.parent
        da_nhap = parent / "DA_NHAP"
        loi_dir = parent / "LOI_CAN_XU_LY"
    elif norm_name in ("2. de chuan hoa", "de chuan hoa"):
        cho_nhap = base_dir
        nhd_root = PROJECT_ROOT / "NGAN_HANG_DE"
        da_nhap = nhd_root / "DA_NHAP"
        loi_dir = nhd_root / "LOI_CAN_XU_LY"
    else:
        cho_nhap = base_dir / "CHO_NHAP"
        da_nhap = base_dir / "DA_NHAP"
        loi_dir = base_dir / "LOI_CAN_XU_LY"

    cho_nhap.mkdir(parents=True, exist_ok=True)
    da_nhap.mkdir(parents=True, exist_ok=True)
    loi_dir.mkdir(parents=True, exist_ok=True)
    return cho_nhap, da_nhap, loi_dir


def load_or_init_config(args: argparse.Namespace) -> dict:
    if args.server and args.token and args.folder:
        return {
            "watch_root": str(Path(args.folder).resolve()),
            "server_url": args.server.rstrip("/"),
            "sync_token": args.token,
            "auto_publish": bool(args.auto_publish),
            "enable_essay": bool(args.enable_essay),
            "poll_seconds": args.interval,
        }

    if CONFIG_PATH.exists() and not args.reconfigure:
        try:
            return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass

    default_root = PROJECT_ROOT / "NGAN_HANG_DE"
    chosen_root = choose_folder_interactive(default_root)

    server_url = input(
        "\nNhập địa chỉ Website Ngân hàng đề (Nhấn Enter nếu đang chạy trên máy này http://localhost:3000): "
    ).strip()
    if not server_url:
        server_url = "http://localhost:3000"
    server_url = server_url.rstrip("/")

    sync_token = input(
        "Nhập mã xác thực FOLDER_SYNC_TOKEN (Nhấn Enter để dùng mã mặc định cục bộ 'local-sync-token-2026'): "
    ).strip()
    if not sync_token:
        sync_token = "local-sync-token-2026"

    auto_pub_ans = input(
        "Tự động công khai đề ngay nếu đề không có cảnh báo? (c/K - mặc định Không, lưu Bản nháp): "
    ).strip().lower()
    auto_publish = auto_pub_ans in ("c", "y", "yes", "1")

    cfg = {
        "watch_root": str(chosen_root),
        "server_url": server_url,
        "sync_token": sync_token,
        "auto_publish": auto_publish,
        "enable_essay": False,
        "poll_seconds": 4,
    }
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n[OK] Đã lưu cấu hình đồng bộ tại: {CONFIG_PATH}")
    return cfg


def load_state() -> dict:
    if STATE_PATH.exists():
        try:
            return json.loads(STATE_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {"synced_hashes": {}}
    return {"synced_hashes": {}}


def save_state(state: dict) -> None:
    STATE_PATH.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")


def build_multipart_body(fields: dict[str, str], file_field: str, filename: str, file_bytes: bytes) -> tuple[bytes, str]:
    boundary = f"----NganHangDeSync{uuid.uuid4().hex}"
    lines: list[bytes] = []
    for k, v in fields.items():
        lines.append(f"--{boundary}\r\n".encode("utf-8"))
        lines.append(f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode("utf-8"))
        lines.append(f"{v}\r\n".encode("utf-8"))

    lines.append(f"--{boundary}\r\n".encode("utf-8"))
    lines.append(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'.encode("utf-8")
    )
    lines.append(
        b"Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n"
    )
    lines.append(file_bytes)
    lines.append(b"\r\n")
    lines.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(lines), f"multipart/form-data; boundary={boundary}"


def upload_docx_file(cfg: dict, docx_path: Path, rel_path: str) -> dict:
    file_bytes = docx_path.read_bytes()
    body, content_type = build_multipart_body(
        fields={
            "relativePath": rel_path,
            "autoPublish": "true" if cfg.get("auto_publish") else "false",
            "enableEssay": "true" if cfg.get("enable_essay") else "false",
        },
        file_field="file",
        filename=docx_path.name,
        file_bytes=file_bytes,
    )

    endpoint = f"{cfg['server_url'].rstrip('/')}/api/admin/import"
    req = urllib.request.Request(
        endpoint,
        data=body,
        method="POST",
        headers={
            "Content-Type": content_type,
            "Authorization": f"Bearer {cfg['sync_token']}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw)
    except urllib.error.HTTPError as e:
        err_text = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {err_text}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"Không kết nối được tới {endpoint}: {e.reason}") from e


def scan_once(cfg: dict, cho_nhap: Path, da_nhap: Path, loi_dir: Path, settle_seconds: float = 1.2) -> int:
    state = load_state()
    server_key = cfg["server_url"].rstrip("/")
    synced_for_server: dict = state.setdefault("synced_hashes", {}).setdefault(server_key, {})

    processed = 0
    candidates = sorted(cho_nhap.rglob("*.docx"))

    for docx_path in candidates:
        if docx_path.name.startswith("~$"):
            continue
        if not is_file_ready_for_read(docx_path, settle_seconds=settle_seconds):
            continue

        digest = sha256_file(docx_path)
        if digest in synced_for_server:
            continue

        rel_path = str(docx_path.relative_to(cho_nhap)).replace("\\", "/")
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        print(f"[{datetime.now().strftime('%H:%M:%S')}] Phát hiện file mới/cập nhật: {rel_path} ...")

        try:
            resp = upload_docx_file(cfg, docx_path, rel_path)
            outcome = (resp.get("outcomes") or [{}])[0]
            status = outcome.get("status", "unknown")

            if status in ("success", "duplicate", "needs_review"):
                synced_for_server[digest] = {
                    "filename": docx_path.name,
                    "relative_path": rel_path,
                    "status": status,
                    "exam_code": outcome.get("examCode"),
                    "version": outcome.get("versionNumber"),
                    "synced_at": datetime.now().isoformat(),
                }
                save_state(state)

                if status == "needs_review":
                    report_file = loi_dir / f"{stamp}_{docx_path.name}.can_kiem_tra.json"
                    report_file.write_text(
                        json.dumps(outcome, indent=2, ensure_ascii=False),
                        encoding="utf-8",
                    )
                    print(f"  -> [CẦN KIỂM TRA] Đã nạp vào ngân hàng đề (v{outcome.get('versionNumber')}), xem chi tiết tại {report_file.name}")
                else:
                    # Sao chép bản lưu vào DA_NHAP (KHÔNG xóa/di chuyển bản gốc trong CHO_NHAP!)
                    backup_copy = da_nhap / docx_path.name
                    if not backup_copy.exists():
                        shutil.copy2(docx_path, backup_copy)
                    report_file = da_nhap / f"{stamp}_{docx_path.name}.report.json"
                    report_file.write_text(
                        json.dumps(outcome, indent=2, ensure_ascii=False),
                        encoding="utf-8",
                    )
                    print(f"  -> [{status.upper()}] Đề: {outcome.get('examTitle')} (v{outcome.get('versionNumber')})")
            else:
                err_msg = outcome.get("errorMessage") or "Lỗi không xác định khi đọc file Word."
                err_file = loi_dir / f"{stamp}_{docx_path.name}.loi.json"
                err_file.write_text(
                    json.dumps(
                        {
                            "filename": docx_path.name,
                            "relative_path": rel_path,
                            "sha256": digest,
                            "error": err_msg,
                            "time": datetime.now().isoformat(),
                        },
                        indent=2,
                        ensure_ascii=False,
                    ),
                    encoding="utf-8",
                )
                # Ghi nhận mã băm lỗi để không lặp vô hạn cùng 1 file hỏng cho đến khi giáo viên sửa file
                synced_for_server[digest] = {
                    "filename": docx_path.name,
                    "status": "failed",
                    "error": err_msg,
                    "synced_at": datetime.now().isoformat(),
                }
                save_state(state)
                print(f"  -> [LỖI] {docx_path.name}: {err_msg}")

            processed += 1
        except Exception as exc:
            print(f"  -> [TẠM HOÃN / LỖI KẾT NỐI] {docx_path.name}: {exc}")

    return processed


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Chương trình đồng bộ thư mục đề Word (.docx) lên Website Ngân hàng đề"
    )
    parser.add_argument("--reconfigure", action="store_true", help="Cài đặt lại thư mục và địa chỉ máy chủ")
    parser.add_argument("--once", action="store_true", help="Quét và đồng bộ 1 lượt rồi thoát")
    parser.add_argument("--server", type=str, help="Địa chỉ máy chủ (VD: https://ten-web.vercel.app)")
    parser.add_argument("--token", type=str, help="Mã xác thực FOLDER_SYNC_TOKEN")
    parser.add_argument("--folder", type=str, help="Đường dẫn thư mục NGAN_HANG_DE hoặc CHO_NHAP")
    parser.add_argument("--auto-publish", action="store_true", help="Tự công khai nếu đề sạch không cảnh báo")
    parser.add_argument("--enable-essay", action="store_true", help="Bật luôn phần Tự luận cho học sinh thi")
    parser.add_argument("--interval", type=int, default=4, help="Chu kỳ quét thư mục (giây)")
    parser.add_argument("--settle", type=float, default=1.0, help="Thời gian chờ ổn định file (giây)")
    args = parser.parse_args()

    cfg = load_or_init_config(args)
    cho_nhap, da_nhap, loi_dir = ensure_folder_structure(Path(cfg["watch_root"]))

    print("\n------------------------------------------------------------")
    print(f" Đang theo dõi thư mục chờ nhập : {cho_nhap}")
    print(f" Báo cáo đề đã nhập             : {da_nhap}")
    print(f" Báo cáo file lỗi / cần xử lý   : {loi_dir}")
    print(f" Máy chủ Website Ngân hàng đề   : {cfg['server_url']}")
    print(" Lưu ý: File Word gốc của giáo viên luôn được giữ nguyên, không bị xóa.")
    print("------------------------------------------------------------")

    if args.once:
        count = scan_once(cfg, cho_nhap, da_nhap, loi_dir, settle_seconds=args.settle)
        print(f"Hoàn tất quét 1 lượt: Đã xử lý {count} tệp mới/cập nhật.")
        return 0

    print("Đang trực chờ file .docx mới (Nhấn Ctrl+C để dừng)...\n")
    try:
        while True:
            scan_once(cfg, cho_nhap, da_nhap, loi_dir, settle_seconds=args.settle)
            time.sleep(max(2, int(cfg.get("poll_seconds", 4))))
    except KeyboardInterrupt:
        print("\nĐã dừng chương trình đồng bộ thư mục.")
        return 0


if __name__ == "__main__":
    sys.exit(main())
