# HƯỚNG DẪN CÀI ĐẶT, VẬN HÀNH & TRIỂN KHAI WEBSITE NGÂN HÀNG ĐỀ TOÁN

Tài liệu này hướng dẫn chi tiết bằng tiếng Việt dễ hiểu để thầy/cô tự chạy Website Ngân hàng đề trên máy tính cá nhân, nạp hàng loạt đề Word (`.docx`) chuẩn hóa, bật đồng bộ thư mục tự động và đưa website lên **Vercel** cho học sinh truy cập làm bài.

---

## 1. Cấu trúc thư mục quan trọng trong dự án

- `src/`: Toàn bộ mã nguồn Website Ngân hàng đề (Next.js App Router, bộ đọc DOCX/MathType/OMML, API chấm bài và giao diện).
- `NGAN_HANG_DE/`
  - `CHO_NHAP/`: Thầy/cô thả các file đề Word `.docx` mới hoặc bản cập nhật vào đây. Hệ thống **chỉ đọc bản sao, không bao giờ xóa hay di chuyển file gốc**.
  - `DA_NHAP/`: Nơi lưu bản sao dự phòng và báo cáo JSON của các đề đã nạp thành công.
  - `LOI_CAN_XU_LY/`: Nơi ghi báo cáo nguyên nhân lỗi hoặc các mục cần giáo viên kiểm tra.
- `Mau de/`: Thư mục chứa đề Word mẫu của giáo viên (`De_Phat_Trien_04_Dap_an.docx`).
- `tools/sync_folder.py` & `sync_folder.cmd`: Chương trình theo dõi thư mục trên máy tính giáo viên và tự động đẩy đề mới lên website (kể cả khi website đặt trên Vercel).
- `chay_web.cmd`: Tệp nhấp đúp để bật nhanh website trên máy tính Windows.
- `.env.example`: Tệp mẫu khai báo các biến môi trường (không chứa mật khẩu thật).

---

## 2. Chạy website trên máy tính cá nhân của giáo viên

### Bước 1 — Yêu cầu phần mềm có sẵn trên máy
- **Node.js** phiên bản 22 trở lên (máy hiện tại đã có sẵn Node.js v24).
- **Python 3** (máy hiện tại đã có sẵn Python 3.14 — dùng cho công cụ đồng bộ thư mục `sync_folder.cmd`).

### Bước 2 — Khởi động website
- **Cách đơn giản nhất:** Nhấp đúp vào tệp **`chay_web.cmd`** trong thư mục dự án.
- **Hoặc chạy bằng dòng lệnh PowerShell / CMD:**
  ```powershell
  npm.cmd install
  npm.cmd run dev
  ```
- Mở trình duyệt truy cập:
  - **Trang Học sinh chọn đề & làm bài:** `http://localhost:3000`
  - **Trang Quản trị dành cho Giáo viên:** `http://localhost:3000/admin`
  - *Thông tin đăng nhập mặc định khi chạy thử trên máy cá nhân:* Tên đăng nhập `giaovien`, Mật khẩu `GiaoVien@2026` (có thể đổi bằng cách tạo tệp `.env.local` từ `.env.example`).

---

## 3. Cách nạp nhiều đề Word (`.docx`), kiểm tra và công khai đề

### Cách 1 — Chọn nhiều file hoặc chọn cả thư mục ngay trên trang Quản trị (Hoạt động cả trên máy cá nhân lẫn Vercel)
1. Đăng nhập vào `http://localhost:3000/admin` (hoặc `https://ten-website-cua-thay.vercel.app/admin`).
2. Bấm menu **Nạp đề hàng loạt & Thư mục** (`/admin/import`).
3. Kiểm tra 2 tùy chọn phía trên:
   - **☑ Tập trung cho học sinh thi 3 loại Trắc nghiệm (Khuyên dùng):** Học sinh làm Phần I (ABCD), Phần II (Đúng/Sai 4 ý chấm lũy tiến `0,1 - 0,25 - 0,5 - 1,0`) và Phần III (Trả lời ngắn) — hệ thống chấm điểm tự động 100%. Nội dung Phần Tự luận (nếu có trong file) vẫn được giữ nguyên trong cơ sở dữ liệu.
   - **☐ Tự công khai ngay sau khi nhập thành công:** Nếu bật, đề đọc sạch 100% sẽ mở ngay cho học sinh; nếu tắt, đề vào trạng thái **Bản nháp** để giáo viên xem trước. *(Lưu ý an toàn: Nếu đề có câu nhắc "như hình vẽ" mà thiếu ảnh hoặc thiếu đáp án, hệ thống luôn chuyển sang **Cần kiểm tra**, không tự công khai).*
4. Bấm một trong hai khung lớn:
   - **Chọn nhiều file Word (.docx):** Chọn cùng lúc hàng chục file `.docx`.
   - **Chọn cả thư mục chứa đề:** Chọn thư mục trên máy tính để hệ thống tự quét mọi file `.docx` bên trong (tự bỏ qua file tạm `~$` của Word).
   - *(Đây là chế độ nạp chủ động theo thao tác của giáo viên trên trình duyệt).*
5. Theo dõi **thanh tiến độ riêng của từng file**:
   - Một file bị hỏng không làm dừng các file còn lại trong lô.
   - Thầy/cô có thể chuyển sang trang khác rồi quay lại `/admin/import` vẫn xem được đầy đủ báo cáo lô nạp (`Thành công`, `Cần kiểm tra`, `Trùng nội dung`, `File lỗi` kèm nguyên nhân cụ thể).

### Cách 2 — Theo dõi thư mục `NGAN_HANG_DE/CHO_NHAP` tự động liên tục trên máy tính giáo viên
Khi muốn chỉ cần thả file Word vào thư mục trên máy tính là đề tự động bay lên website (kể cả khi website đã đưa lên Vercel):
1. Nhấp đúp tệp **`sync_folder.cmd`**.
2. Trong lần chạy đầu tiên, chương trình sẽ hỏi:
   - **Thư mục cần theo dõi:** Nhấn `Enter` để dùng `NGAN_HANG_DE` (theo dõi `NGAN_HANG_DE/CHO_NHAP`), hoặc gõ `c` để mở cửa sổ chọn bất kỳ thư mục nào trên máy.
   - **Địa chỉ Website Ngân hàng đề:** Nhập địa chỉ Vercel của thầy (ví dụ `https://ngan-hang-de-toan.vercel.app`) hoặc nhấn `Enter` nếu chạy thử ở `http://localhost:3000`.
   - **Mã xác thực `FOLDER_SYNC_TOKEN`:** Nhập đúng mã `FOLDER_SYNC_TOKEN` thầy đã đặt trên Vercel (lưu cục bộ trên máy giáo viên tại `tools/sync_config.local.json`, không bao giờ lộ ra trình duyệt).
3. Từ đó về sau, mỗi khi thầy lưu xong file `.docx` vào thư mục `CHO_NHAP`:
   - Chương trình chờ Word ghi xong hoàn toàn mới gửi file lên website.
   - Không nạp lặp lại file trùng nội dung (kiểm tra bằng mã băm SHA-256).
   - Nếu thầy sửa nội dung đề cùng Mã đề, hệ thống tự tạo **Phiên bản mới (`v2`, `v3`...)** mà không xóa điểm hay bài làm của phiên bản cũ.
   - File gốc của thầy luôn được giữ nguyên tại chỗ.

*(Muốn đổi lại thư mục hoặc địa chỉ máy chủ về sau, chạy lệnh: `python tools/sync_folder.py --reconfigure`).*

### Bước Xem trước & Công khai đề
1. Từ danh sách đề (`/admin`), bấm **Xem & Sửa** ở đề vừa nạp.
2. Kiểm tra công thức Toán (bấm vào công thức để phóng to), hình vẽ, các phương án A/B/C/D, mệnh đề Đúng/Sai a/b/c/d và hộp **🔒 Khu vực Giáo viên — Đáp án & Hướng dẫn chấm**.
3. Có thể bấm **Tải file Word nguồn (.docx) đối chiếu** để mở lại đúng file gốc.
4. Nếu có hình ảnh rời chưa rõ thuộc câu nào, chọn câu hỏi trong hộp vàng phía trên rồi bấm **Gắn hình vào câu này**.
5. Sửa Khối, Học kỳ, Chủ đề, Thời lượng nếu cần, sau đó bấm **Duyệt & Công khai đề cho Học sinh**.

---

## 4. Dịch vụ cần kết nối lần đầu & Hướng dẫn triển khai lên Vercel

Khi triển khai lên nền tảng đám mây **Vercel** (miễn phí khởi tạo, chịu tải tốt trên điện thoại và máy tính), vì môi trường Serverless của Vercel không giữ tệp ghi tạm trên ổ cứng cục bộ, giáo viên cần kết nối **3 dịch vụ trong lần đầu tiên**:

1. **Tài khoản Vercel** (`https://vercel.com`) — nơi chạy website.
2. **Cơ sở dữ liệu Turso / LibSQL** (tích hợp ngay trên **Vercel Marketplace** — gói miễn phí hỗ trợ hàng trăm nghìn dòng dữ liệu đề thi và bài làm).
3. **Kho lưu trữ tệp Vercel Blob** (tích hợp sẵn trong mục **Storage** của Vercel — lưu bền vững file Word gốc, hình hình học và ảnh công thức).

### Quy trình triển khai từng bước lên Vercel

#### Bước 1 — Đưa mã nguồn lên GitHub (hoặc dùng Vercel CLI)
- Tạo một kho mã nguồn (Private Repository) trên GitHub và đẩy thư mục dự án này lên (tệp `.gitignore` và `.vercelignore` đã tự động loại bỏ các tệp nhạy cảm và dữ liệu thử nghiệm cục bộ).
- Đăng nhập `https://vercel.com` -> bấm **Add New... -> Project** -> chọn kho GitHub vừa tạo (Framework: **Next.js**).

#### Bước 2 — Kết nối Cơ sở dữ liệu Turso & Kho tệp Vercel Blob
Trong trang quản lý Project trên Vercel, mở thẻ **Storage**:
1. **Tạo Vercel Blob:** Chọn **Create Database / Store -> Blob** -> Bấm **Connect to Project**. Vercel sẽ tự động điền biến `BLOB_READ_WRITE_TOKEN`.
2. **Kết nối Turso (LibSQL):** Chọn **Browse Marketplace -> Turso** (hoặc dùng lệnh CLI `vercel install tursocloud`) -> Bấm **Connect to Project**. Vercel sẽ tự động điền `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN`.

#### Bước 3 — Khai báo các biến bảo mật trong Environment Variables
Mở **Project Settings -> Environment Variables** trên Vercel và thêm các biến sau (xem mẫu trong `.env.example`):

| Tên biến | Ý nghĩa & Giá trị cần đặt |
| :--- | :--- |
| `ADMIN_USERNAME` | Tên đăng nhập giáo viên (ví dụ: `thaytoan`) |
| `ADMIN_PASSWORD` | Mật khẩu mạnh dùng đăng nhập trang `/admin` |
| `AUTH_SECRET` | Chuỗi ngẫu nhiên dài tối thiểu 32 ký tự để ký bảo mật phiên đăng nhập |
| `FOLDER_SYNC_TOKEN` | Chuỗi khóa bí mật riêng để nhập vào công cụ `sync_folder.cmd` trên máy giáo viên |
| `TURSO_DATABASE_URL` | Tự động có khi kết nối Turso ở Bước 2 |
| `TURSO_AUTH_TOKEN` | Tự động có khi kết nối Turso ở Bước 2 |
| `BLOB_READ_WRITE_TOKEN` | Tự động có khi kết nối Vercel Blob ở Bước 2 |

#### Bước 4 — Bấm Deploy & Bắt đầu sử dụng
- Bấm **Deploy** (hoặc **Redeploy** sau khi thêm biến môi trường).
- Sau ~1 phút, thầy/cô có đường dẫn chính thức (ví dụ `https://ngan-hang-de-toan.vercel.app`):
  - Gửi đường dẫn trang chủ cho học sinh vào chọn đề làm bài.
  - Thầy/cô vào `/admin` để quản lý Ngân hàng đề và xem/xuất bảng điểm Excel/CSV tập trung.
