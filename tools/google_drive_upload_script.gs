/**
 * SCRIPT TỰ ĐỘNG NHẬN ẢNH ĐỀ TOÁN LƯU LÊN GOOGLE DRIVE & TRẢ VỀ LINK CÔNG KHAI
 *
 * Cách cài đặt 1 lần duy nhất (miễn phí 100% trên tài khoản Gmail của thầy):
 * 1. Mở https://script.google.com -> bấm "Dự án mới" (New project).
 * 2. Xóa mã mặc định, dán toàn bộ nội dung tệp này vào rồi bấm Lưu (Ctrl + S).
 * 3. Bấm nút "Triển khai" (Deploy) ở góc phải trên -> "Tùy chọn triển khai mới" (New deployment):
 *    - Chọn loại: "Ứng dụng web" (Web app).
 *    - Thực thi dưới dạng: "Tôi" (Me).
 *    - Ai có quyền truy cập: "Bất kỳ ai" (Anyone).
 *    - Bấm "Triển khai" -> cấp quyền Google Drive -> Sao chép đường dẫn URL ứng dụng web (`https://script.google.com/macros/s/.../exec`).
 * 4. Mở thư mục `tools/` trong dự án, tạo tệp `drive_config.json` (theo mẫu `drive_config.example.json`)
 *    và dán URL vừa chép vào trường `"driveWebhookUrl"`.
 * Từ lần sau, mỗi khi chạy chuẩn hóa đề, các ảnh phức tạp (biểu đồ, tranh thực tế khó chuyển sang TikZ)
 * sẽ tự động đẩy lên thư mục `Ngan_Hang_De_Anh` trên Google Drive và gắn link hiển thị trực tiếp trong đề!
 */
function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var folderName = 'Ngan_Hang_De_Anh';
    var folders = DriveApp.getFoldersByName(folderName);
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);

    var bytes = Utilities.base64Decode(payload.base64);
    var blob = Utilities.newBlob(
      bytes,
      payload.mimeType || 'image/png',
      payload.filename || ('anh_de_' + new Date().getTime() + '.png')
    );

    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    var fileId = file.getId();
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        fileId: fileId,
        url: 'https://drive.google.com/file/d/' + fileId + '/view',
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
