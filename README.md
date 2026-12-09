# Hệ thống Website Ngân Hàng Đề Ôn Tập Toán — An Phúc Education

Hệ thống **Website Ngân hàng đề & Kiểm tra Toán trực tuyến** độc lập (chạy trực tiếp trên **Vercel** hoặc máy chủ riêng / máy tính giáo viên, không phụ thuộc Google Forms), được thiết kế tối ưu cho **đề Word (`.docx`) đã chuẩn hóa** theo cấu trúc mới GDPT 2018.

## Điểm nổi bật

1. **Đọc trực tiếp cấu trúc file Word `.docx` chuẩn hóa:**
   - Giải mã chính xác cả **công thức MathType OLE/WMF** (`Equation.DSMT4` như trong đề mẫu `Mau de/De_Phat_Trien_04_Dap_an.docx`) lẫn **công thức Word Equation (OMML)** và công thức LaTeX, hiển thị sắc nét bằng KaTeX trên cả máy tính và điện thoại (bấm vào công thức để phóng to, không tràn màn hình di động).
   - Trích xuất nguyên gốc **hình học, đồ thị, bảng biểu** nhúng trong Word (không cắt mất nhãn điểm hay số đo, hỗ trợ **hình dùng chung cho nhóm nhiều câu**, bấm phóng to hình).
   - Tuyệt đối không tự ý viết lại đề, không đổi số liệu, không xóa hay di chuyển file gốc của giáo viên.
   - Nếu phát hiện câu hỏi nhắc tới *"như hình vẽ"* nhưng thiếu ảnh, thiếu đáp án hoặc có ảnh chưa rõ thuộc câu nào, hệ thống tự chuyển đề sang trạng thái **Cần kiểm tra** để giáo viên duyệt.

2. **Tập trung tối ưu 3 dạng câu hỏi Trắc nghiệm chuẩn GDPT 2018 (kèm hỗ trợ Tự luận tùy chọn):**
   - **Phần I — Trắc nghiệm 4 phương án (`A, B, C, D`):** chấm tự động theo biểu điểm từng phần.
   - **Phần II — Trắc nghiệm Đúng / Sai (`a, b, c, d`):** chấm điểm **lũy tiến chuẩn Bộ GD&ĐT** (`1 ý đúng = 0,1đ`, `2 ý = 0,25đ`, `3 ý = 0,5đ`, `4 ý = 1,0đ`).
   - **Phần III — Trắc nghiệm Trả lời ngắn:** chuẩn hóa thông minh cấu hình được (khoảng trắng, dấu âm, dấu phẩy `,` và dấu chấm `.` thập phân).
   - **Phần IV — Tự luận (nếu file Word có):** lưu giữ nguyên vẹn đề và lời giải; mặc định ẩn khi thi để chấm tự động 100% 3 phần Trắc nghiệm, giáo viên có thể bật cho học sinh làm và chấm tay bất cứ lúc nào.

3. **Nạp đề hàng loạt & Đồng bộ thư mục tự động:**
   - Nút **Chọn nhiều file Word** và **Chọn cả thư mục** ngay trên trang Quản trị (`/admin/import`) với thanh tiến độ riêng cho từng file.
   - Công cụ **`sync_folder.cmd`** (`tools/sync_folder.py`) chạy trên máy tính giáo viên: tự theo dõi thư mục `NGAN_HANG_DE/CHO_NHAP`, đợi Word lưu xong mới đẩy lên website Vercel, chống nạp trùng bằng mã băm SHA-256 và tự tạo phiên bản mới (`v2, v3...`) khi đề được cập nhật.

4. **Bảo mật đáp án & Quản lý kết quả tập trung:**
   - Đáp án, lời giải và file Word gốc được cô lập ở máy chủ; trình duyệt học sinh **không thể xem đáp án hoặc tải file Word nguồn** trước khi nộp bài.
   - Chống trùng mã học sinh và ngăn xem bài của bạn khác bằng **Mã học sinh + Lớp + Mã PIN cá nhân 4–6 số**.
   - Thống kê điểm theo đề, theo lớp, theo học sinh, chỉ ra **các câu nhiều học sinh làm sai nhất** và xuất bảng điểm **Excel / CSV** có ghi rõ mã đề và phiên bản đề.

---

## Chạy nhanh trên máy giáo viên

1. Nhấp đúp tệp **`chay_web.cmd`** (hoặc mở PowerShell chạy `npm.cmd run dev`).
2. Mở trình duyệt:
   - Phòng thi Học sinh: `http://localhost:3000`
   - Quản trị Giáo viên: `http://localhost:3000/admin` (Tài khoản chạy thử mặc định trên máy cá nhân: `giaovien` / `GiaoVien@2026`).

Xem hướng dẫn chi tiết đầy đủ cách vận hành, đồng bộ thư mục và triển khai lên **Vercel** tại tệp [HUONG_DAN_CAI_DAT_VAN_HANH.md](HUONG_DAN_CAI_DAT_VAN_HANH.md).
