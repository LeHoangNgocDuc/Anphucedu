# HƯỚNG DẪN CÀI ĐẶT, VẬN HÀNH & SỬ DỤNG WEBSITE NGÂN HÀNG ĐỀ TOÁN

Tài liệu này hướng dẫn chi tiết bằng tiếng Việt dễ hiểu để thầy/cô sử dụng đầy đủ các chức năng **Nạp đề, Phân loại, Sửa đề & Công thức Toán, Công khai, Xóa / Khôi phục**, cũng như vận hành đồng bộ thư mục và triển khai trên **Vercel**.

---

## 1. Cấu trúc thư mục quan trọng trong dự án

- `src/`: Toàn bộ mã nguồn Website Ngân hàng đề (Next.js App Router, bộ đọc DOCX/MathType/OMML/Toán mã LaTeX `$...$` & Hình học LaTeX TikZ SVG, bộ nhận diện phân loại tự động, trình sửa đề/công thức/hình TikZ, API chấm bài và giao diện thích ứng điện thoại/máy tính).
- `1. De/` và `2. De chuan hoa/`: Thư mục chứa đề Word gốc của giáo viên và đề đã chuẩn hóa sang **Toán mã LaTeX + Hình học TikZ** (`chuan_hoa_va_nap.cmd` / `tools/chuan_hoa_de.py`).
- `NGAN_HANG_DE/`
  - `CHO_NHAP/`: Thầy/cô thả các file đề Word `.docx` mới hoặc bản cập nhật vào đây. Hệ thống **chỉ đọc bản sao, không bao giờ xóa hay di chuyển file gốc**.
  - `DA_NHAP/`: Nơi lưu bản sao dự phòng và báo cáo JSON của các đề đã nạp thành công.
  - `LOI_CAN_XU_LY/`: Nơi ghi báo cáo nguyên nhân lỗi hoặc các mục cần giáo viên kiểm tra.
- `Mau de/`: Thư mục chứa đề Word mẫu gốc (`De_Phat_Trien_04_Dap_an.docx`).
- `tools/sync_folder.py` & `sync_folder.cmd`: Chương trình theo dõi thư mục trên máy tính giáo viên và tự động đẩy đề mới lên website (kể cả khi website đặt trên Vercel).
- `chay_web.cmd`: Tệp nhấp đúp để bật nhanh website trên máy tính Windows.
- `.env.example`: Tệp mẫu khai báo các biến môi trường (tuyệt đối không chứa mật khẩu thật).

---

## 2. Hướng dẫn học sinh tìm đề và làm bài trên Điện thoại & Máy tính

Khi học sinh mở trang chủ website:
1. **Bước 1 — Chọn lớp / khối:** Bấm chọn khối lớp (`Toán 6` đến `Toán 12`).
2. **Bước 2 — Chọn loại nội dung:**
   - **Ôn tập thường xuyên:**
     - **Bước 3:** Chọn **Chương** (hệ thống tự động ẩn các chương chưa có đề).
     - **Bước 4:** Chọn **Bài học trong chương**, hoặc chọn **Tất cả bài trong chương** để xem toàn bộ đề ôn tập của chương đó.
   - **Kiểm tra định kỳ:**
     - **Bước 3:** Chọn kỳ kiểm tra (`GKI — Giữa kỳ I`, `CKI — Cuối kỳ I`, `GKII — Giữa kỳ II`, `CKII — Cuối kỳ II`). Hệ thống chỉ hiển thị đúng các đề thuộc khối và kỳ đã chọn.
3. Học sinh luôn nhìn thấy thanh đường dẫn đang chọn (ví dụ: `Toán 6 → Ôn tập thường xuyên → Chương 1... → Bài 3...`), ô **Tìm nhanh tên đề** và nút **Chọn lại từ đầu**.
4. **Trong phòng làm bài trên điện thoại:**
   - Không bị tràn ngang trang web; công thức và phương án trả lời cỡ chữ rõ ràng, dễ chạm.
   - **Hình vẽ hình học / tia số / đồ thị:** Bấm trực tiếp vào hình hoặc nút **Phóng to toàn màn hình** để phóng lớn, thu nhỏ (`+`, `-`, `100%`) và bấm **Đóng** quay lại bài. Với hình quá rộng (như tia số dài), học sinh có thể vuốt ngang ngay trong khung hình. Nếu mạng yếu, có nút **Bấm để tải lại hình** và tự tải lại khi có mạng.
   - Thanh **Tiến độ & Chuyển câu nhanh** ở cuối màn hình điện thoại giúp chuyển tới câu bất kỳ và nộp bài mà không che khuất nội dung câu hỏi.

---

## 3. Hướng dẫn Giáo viên sử dụng 5 mục quản trị cốt lõi

Đăng nhập trang quản trị tại `/admin` (ví dụ: `https://ten-web-cua-thay.vercel.app/admin`).

### 3.1. Nạp đề & Tự động Phân loại (`/admin/import`)

1. Mở mục **Nạp đề hàng loạt & Thư mục** (`/admin/import`).
2. Bấm **Chọn nhiều file Word (.docx)** hoặc **Chọn cả thư mục chứa đề**.
3. **Bước Xác nhận phân loại trước khi lưu:**
   - Hệ thống tự động đọc từng file `.docx` (từ tên file như `D6C1B3.docx`, `D6C1LTC.docx`, tiêu đề và phần đầu đề) để điền sẵn:
     - **Môn học** và **Khối lớp** (`Toán 6`..`Toán 12`).
     - **Loại nội dung:** `Ôn tập thường xuyên` hoặc `Kiểm tra định kỳ`.
     - Nếu là kiểm tra định kỳ: tự nhận diện đúng `GKI`, `CKI`, `GKII`, `CKII` (không đổi thành ôn tập chương).
     - Nếu là ôn tập thường xuyên: tự ánh xạ đúng **Chương** và **Bài** theo **Danh mục thống nhất** của website (thầy có thể bấm `+ Thêm mục` để thêm Chương/Bài mới vào danh mục dùng chung).
     - Nếu trường nào không rõ, hệ thống để **Chưa phân loại** để thầy chọn, không tự đoán.
     - Hiển thị đầy đủ thống kê: **Số phần, Số câu, Thang điểm, Số câu có đáp án/lời giải, Số công thức Toán, Số hình vẽ/bảng** và trạng thái phiên bản (`Đề mới v1`, `Cập nhật lên v2`, hoặc `Trùng 100%`).
4. Thầy kiểm tra/chỉnh lại phân loại ngay trên biểu mẫu rồi bấm:
   - **Lưu Bản nháp:** Đưa đề vào ngân hàng ở trạng thái nháp để sửa hoặc xem trước thêm.
   - **Lưu & Công khai đề hợp lệ:** Mở ngay các đề sạch cho học sinh. Nếu file có cảnh báo (thiếu hình, thiếu đáp án, công thức cần kiểm tra), hệ thống tự giữ ở trạng thái **Chờ giáo viên kiểm tra**, không bao giờ công khai âm thầm đề lỗi.

### 3.2. Sửa thông tin đề, Sửa câu hỏi & Thứ tự câu (`/admin/exams/[id]`)

Từ danh sách đề (`/admin`), bấm nút **Sửa đề** ở đề bất kỳ:
- **Cột trái — Phân loại & Cấu hình:**
  - Đổi Tên đề, Khối lớp, Loại nội dung (`Ôn tập thường xuyên` / `Kiểm tra định kỳ`), Chương, Bài, Hướng dẫn làm bài cho học sinh, Thời lượng, Hẹn giờ mở/đóng đề và quy tắc chấm trả lời ngắn -> bấm **Lưu phân loại & cấu hình**.
- **Cột phải — Xem trước Máy tính / Điện thoại (375px) & Sửa nội dung:**
  - Chuyển đổi qua lại nút **Máy tính** và **Điện thoại (375px)** để kiểm tra bố cục thực tế học sinh sẽ nhìn thấy.
  - Trên từng câu hỏi có thanh công cụ:
    - **Sửa câu hỏi:** Mở cửa sổ sửa toàn diện nội dung đề bài, thêm/thay/xóa hình vẽ, sửa phương án `A, B, C, D`, sửa mệnh đề Đúng/Sai `a, b, c, d` (có nút `↑` / `↓` đổi thứ tự ý nhỏ), đổi đáp án đúng, sửa điểm từng câu và sửa lời giải/hướng dẫn chấm.
    - **Mũi tên `↑` / `↓`:** Đổi thứ tự các câu hỏi trong phần.
    - **`+ Thêm câu hỏi mới`** ở cuối mỗi phần hoặc **`+ Nhóm dẫn chung`** để tạo đoạn dẫn/hình vẽ dùng chung cho nhiều câu.
- **Bảo toàn tuyệt đối bài làm cũ (Phiên bản đề):**
  - Sau khi sửa nội dung, thanh lưu ở đầu trang sẽ xuất hiện.
  - Nếu đề **đã có học sinh làm bài**, hệ thống tự động lưu thành **Phiên bản mới (`v2`, `v3`...)** — toàn bộ bài làm, câu trả lời và điểm số cũ vẫn gắn nguyên vẹn với phiên bản cũ.

### 3.3. Sửa công thức MathType và Equation

1. Ngay trên màn hình xem trước đề (hoặc bên trong cửa sổ **Sửa câu hỏi**), cạnh mỗi công thức Toán đều có nút **`Sửa`** (hoặc bấm `+ Công thức Toán` để chèn mới).
2. Cửa sổ **Sửa công thức MathType / Equation** cho phép:
   - Xem công thức hiện tại phóng lớn để đối chiếu.
   - **Cách 1 — Nhập / Sửa bằng trình công thức LaTeX & Bảng ký hiệu nhanh:** Bấm chèn nhanh phân số `a/b`, căn bậc hai `√x`, căn bậc n, số mũ `xⁿ`, chỉ số dưới `xₙ`, góc `∠ABC`, độ `90°`, song song `∥`, vuông góc `⊥`, tam giác `△`, hệ phương trình... và xem ngay kết quả trực tiếp trên cả khung **Máy tính** lẫn khung **Điện thoại (320px)**.
   - **Cách 2 — Thay bằng ảnh công thức mới:** Nếu công thức gốc là ảnh trích từ MathType hoặc công thức phức tạp, thầy chọn tải tệp ảnh công thức mới (`PNG, JPG, SVG`), xem trước rồi bấm **Xác nhận công thức**.
   - Có thể **Xóa công thức** hoặc bấm **Hủy sửa** để quay về nội dung cũ.

### 3.3b. Chuẩn hóa đề Toán mã LaTeX & Hình học TikZ (`tools/chuan_hoa_de.py`)

- Khi chạy `python tools/chuan_hoa_de.py --force` (hoặc `chuan_hoa_va_nap.cmd`), hệ thống quét toàn bộ file `.docx` trong `1. De/` (kể cả các thư mục con như `26_27_CKI/`) và xuất bản chuẩn hóa sang `2. De chuan hoa/` mà **giữ nguyên 100% file gốc**:
  1. **Công thức Toán sang LaTeX:** Tự động giải mã công thức MathType (OLE/WMF `TeX Input Language`) và Word Equation (`OMML`) sang mã LaTeX `$...$` / `$$...$$`, đồng thời nhận diện nguyên vẹn các đề đã gõ sẵn mã LaTeX (`$...$`, `\begin{cases}`, `**in đậm**`, `HƯỚNG DẪN GIẢI CHI TIẾT`).
  2. **Hình học phẳng sang mã LaTeX TikZ:** Tự động chuyển các hình vẽ hình học phẳng (hai đường thẳng song song bị cắt bởi cát tuyến, tam giác cân/vuông, đường phân giác/trung trực/đường cao, tia số, sơ đồ Venn) sang khối mã `\begin{tikzpicture} ... \end{tikzpicture}` ngay trong file Word chuẩn hóa, đồng thời dọn sạch các tệp `.wmf`/`.bin` rác giúp dung lượng file giảm từ ~1 MB xuống chỉ còn ~20–130 KB. Các biểu đồ thống kê số liệu (biểu đồ quạt, cột, đoạn thẳng) và tranh minh họa thực tế vẫn được giữ nguyên ảnh gốc sắc nét.
  3. **Hiển thị & Chỉnh sửa Hình LaTeX TikZ trên Web:** Khi nạp lên Ngân hàng đề, website tự động biên dịch mã `\begin{tikzpicture}` thành hình **Vector SVG** sắc nét trên mọi kích thước màn hình điện thoại và máy tính (hỗ trợ bấm phóng to toàn màn hình). Trong trang **Sửa đề**, giáo viên có thể bấm **`Sửa mã hình LaTeX`** ngay dưới hình hoặc bấm **`+ Hình LaTeX (TikZ)`** để chỉnh sửa tọa độ, điểm, góc, nhãn và xem trước trực tiếp.
  4. **Xử lý Bảng, Dán ảnh `Ctrl+V`, Tự đẩy ảnh khó tạo code lên Google Drive & Sửa nguyên câu:**
     - **Bảng số liệu:** Tự động hiển thị mọi bảng trong Word (kể cả gộp ô ngang/dọc), bảng LaTeX `\begin{tabular}...\end{tabular}` và bảng Markdown `| Cột 1 | Cột 2 |`.
     - **Sửa nguyên nội dung một câu:** Bấm **`Sửa nguyên câu`** ở bất kỳ câu hỏi nào để sửa/dán toàn bộ đề bài, công thức `$...$`, bảng `|...|`, hình TikZ, phương án `A. B. C. D.`, đáp án và lời giải trong **1 ô văn bản duy nhất** kèm xem trước trực tiếp.
     - **Dán ảnh `Ctrl + V` & Link Google Drive:** Ngay trong ô sửa câu hỏi, nhấn **`Ctrl + V`** để dán thẳng ảnh chụp màn hình (`Win + Shift + S`) hoặc bấm **`Link ảnh Drive`** để dán link chia sẻ ảnh Google Drive. Để công cụ chuẩn hóa tự động đẩy các ảnh khó tạo code TikZ lên Google Drive và chèn link vào đề, thầy chỉ cần cài 1 lần tệp `tools/google_drive_upload_script.gs` trên `script.google.com` và dán URL vào `tools/drive_config.json`.

### 3.4. Kiểm tra hình vẽ & Công khai đề

- Trước khi công khai, hệ thống tự động kiểm tra toàn bộ hình vẽ trong đề. Nếu phát hiện ảnh nào bị lỗi hoặc thiếu tệp, biểu ngữ cảnh báo đỏ sẽ hiện ngay đầu trang và khóa thao tác công khai âm thầm cho đến khi giáo viên thay ảnh hợp lệ.
- Khi đề đã chuẩn, bấm nút **Duyệt & Công khai đề cho Học sinh** (hoặc nút **Công khai** ở danh sách đề).
- Muốn tạm đóng đề, bấm nút **Ẩn** để chuyển đề về Bản nháp.

### 3.5. Xóa đề, Xóa hàng loạt, Thùng rác & Khôi phục (`/admin`)

1. **Xóa từng đề:** Bấm nút **Xóa đề** ở dòng đề cần xóa -> hộp thoại xác nhận hiện rõ tên đề sắp xóa.
2. **Xóa hàng loạt:** Tích chọn ô vuông ở đầu nhiều đề (hoặc tích ô chọn tất cả trên trang) -> bấm **Xóa N đề đã chọn (Chuyển vào Thùng rác)** trên thanh thao tác đen.
3. **Sau khi xác nhận xóa:**
   - Đề biến mất ngay lập tức khỏi trang chọn đề của học sinh.
   - Mọi bài làm và kết quả cũ của học sinh được **giữ nguyên 100%**.
4. **Khôi phục đề đã xóa nhầm:**
   - Bấm thẻ **Thùng rác** trên đầu trang Quản lý Ngân hàng đề.
   - Bấm **Khôi phục** ở từng đề, hoặc tích chọn nhiều đề rồi bấm **Khôi phục N đề đã chọn**.
5. **Xóa vĩnh viễn:**
   - Chỉ xuất hiện bên trong thẻ **Thùng rác**, có hộp cảnh báo xác nhận riêng.
   - Nếu đề đã có lịch sử học sinh làm bài, hệ thống tự động bảo vệ và giữ lại trong Thùng rác để không bao giờ làm mất bảng điểm của học sinh.

---

## 4. Dịch vụ kết nối trên Vercel

Website triển khai trên **Vercel** sử dụng các biến môi trường trong **Project Settings → Environment Variables** (xem mẫu `.env.example`):

| Tên biến | Vai trò |
| :--- | :--- |
| `ADMIN_USERNAME` | Tên đăng nhập trang quản trị `/admin` |
| `ADMIN_PASSWORD` | Mật khẩu giáo viên đăng nhập `/admin` |
| `AUTH_SECRET` | Khóa bí mật ký phiên đăng nhập (tối thiểu 32 ký tự) |
| `FOLDER_SYNC_TOKEN` | Khóa xác thực dành cho công cụ đồng bộ thư mục `sync_folder.cmd` |
| `TURSO_DATABASE_URL` | Địa chỉ cơ sở dữ liệu Turso / LibSQL lưu bền vững đề, phiên bản và điểm |
| `TURSO_AUTH_TOKEN` | Khóa kết nối cơ sở dữ liệu Turso / LibSQL |
| `BLOB_READ_WRITE_TOKEN` | Khóa kho lưu trữ tệp Vercel Blob (lưu file Word gốc, hình vẽ và ảnh công thức) |
