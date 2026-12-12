---
name: chuan-hoa-de
description: >-
  Chuẩn hóa đề Word (.docx) từ thư mục '1. De' sang '2. De chuan hoa' (Toán mã LaTeX,
  Hình học TikZ, bỏ dấu tương đương ⇔, dọn rác media) và tự động di chuyển toàn bộ
  file gốc cùng thư mục con đã xử lý trong '1. De' sang thư mục lưu trữ '3. Da chuan hoa'.
  Dùng skill này mỗi khi giáo viên yêu cầu chuẩn hóa đề hoặc chạy chuẩn hóa một thư mục đề.
---

# Quy trình Chuẩn hóa Đề Word (`1. De` → `2. De chuan hoa` → chuyển nguồn sang `3. Da chuan hoa`)

## 1. Quy ước 3 thư mục cố định

1. **`1. De`** — Nơi giáo viên đặt các file `.docx` mới (kể cả phân theo thư mục con như `26_27_CKI/1. Toan 6/...`) đang chờ chuẩn hóa.
2. **`2. De chuan hoa`** — Nơi lưu bản đề đã chuẩn hóa (LaTeX `$...$`, hình học TikZ `\begin{tikzpicture}...\end{tikzpicture}`, bỏ sạch dấu tương đương `\Leftrightarrow`/`⇔`, dọn tệp rác `.wmf`) để nạp lên website Ngân hàng đề.
3. **`3. Da chuan hoa`** — Nơi lưu trữ toàn bộ **file gốc và cấu trúc thư mục con** được tự động di chuyển từ `1. De` sang ngay sau khi chuẩn hóa thành công.

## 2. Cách chạy chuẩn hóa

### Chuẩn hóa toàn bộ thư mục `1. De`
```powershell
python -X utf8 tools/chuan_hoa_de.py
```

### Chuẩn hóa riêng một thư mục con cụ thể trong `1. De`
```powershell
python -X utf8 tools/chuan_hoa_de.py --src "1. De\<duong_dan_thu_muc_con>" --dst "2. De chuan hoa\<duong_dan_thu_muc_con>" --force
```

## 3. Quy tắc di chuyển an toàn sau khi chuẩn hóa

- Chỉ di chuyển những file đã chuẩn hóa **thành công** (hoặc đã có bản chuẩn hóa hợp lệ trong `2. De chuan hoa`) sang **`3. Da chuan hoa`**, giữ nguyên 100% cấu trúc thư mục con gốc.
- **Tuyệt đối không xóa file gốc** — luôn dùng thao tác di chuyển (`move`) sang `3. Da chuan hoa`.
- Nếu có file bị `[LỖI]`, giữ nguyên file lỗi đó trong `1. De` để giáo viên kiểm tra và báo rõ tên file + nguyên nhân lỗi.
- Sau khi di chuyển xong toàn bộ file trong một thư mục con của `1. De`, tự động dọn các thư mục con rỗng trong `1. De` (giữ nguyên bản thân thư mục gốc `1. De` luôn sẵn sàng nhận lô đề mới).

## 4. Thời gian làm bài: luôn 90 phút

- Mọi đề sau chuẩn hóa **luôn có thời gian làm bài = 90 phút**, bất kể file gốc ghi bao nhiêu phút (hoặc không ghi).
- `tools/chuan_hoa_de.py` tự sửa dòng `Thời gian làm bài: N phút` (kể cả dạng `$N$ phút`) và nhãn `[THỜI GIAN: N]` thành 90; nếu đề chưa có nhãn thì tự thêm `[THỜI GIAN: 90]` ở đầu đề. Hằng số: `EXAM_DURATION_MINUTES = 90`.
- Bộ đọc DOCX (`src/lib/docx/parser.ts`) cũng mặc định 90 phút khi không tìm thấy thời gian.
- Chỉ đổi khi giáo viên yêu cầu rõ một đề cụ thể khác (sửa trong trang quản trị, không sửa trong skill).

## 5. Kiểm tra bắt buộc sau khi chạy

1. Xác nhận 0 dấu tương đương (`\Leftrightarrow`, `\leftrightarrow`, `⇔`) còn sót trong file chuẩn hóa ở `2. De chuan hoa`.
2. Xác nhận các khối `\begin{tikzpicture}...\end{tikzpicture}` biên dịch thành công bằng `compileTikzToSvg()` trong `src/lib/tikz-to-svg.ts`.
3. Xác nhận toàn bộ file & thư mục con đã chuẩn hóa trong `1. De` đã được chuyển gọn sang `3. Da chuan hoa`.
4. Xác nhận mỗi đề chuẩn hóa có `[THỜI GIAN: 90]` (hoặc dòng `Thời gian làm bài: $90$ phút`).
