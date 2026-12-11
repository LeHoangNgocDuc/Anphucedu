import type {
  ContentCategory,
  CurriculumChapter,
  CurriculumMap,
  ExamClassification,
  PeriodicTerm,
} from './types';

/**
 * Danh mục thống nhất chương trình Toán phổ thông (Khối 6 -> 12, chuẩn GDPT 2018).
 * Giáo viên có thể bổ sung thêm Chương/Bài mới ngay trên giao diện quản trị và lưu chung vào CSDL.
 */
export const DEFAULT_CURRICULUM_CATALOG: CurriculumMap = {
  '6': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Tập hợp các số tự nhiên',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tập hợp' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Cách ghi số tự nhiên' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Thứ tự trong tập hợp các số tự nhiên' },
        { lessonCode: 'B4', lessonName: 'Bài 4. Phép cộng và phép trừ số tự nhiên' },
        { lessonCode: 'B5', lessonName: 'Bài 5. Phép nhân và phép chia số tự nhiên' },
        { lessonCode: 'B6', lessonName: 'Bài 6. Lũy thừa với số mũ tự nhiên' },
        { lessonCode: 'B7', lessonName: 'Bài 7. Thứ tự thực hiện các phép tính' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Tính chia hết trong tập hợp các số tự nhiên',
      lessons: [
        { lessonCode: 'B8', lessonName: 'Bài 8. Quan hệ chia hết và tính chất' },
        { lessonCode: 'B9', lessonName: 'Bài 9. Dấu hiệu chia hết' },
        { lessonCode: 'B10', lessonName: 'Bài 10. Số nguyên tố' },
        { lessonCode: 'B11', lessonName: 'Bài 11. Ước chung và ước chung lớn nhất' },
        { lessonCode: 'B12', lessonName: 'Bài 12. Bội chung và bội chung nhỏ nhất' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Số nguyên',
      lessons: [
        { lessonCode: 'B13', lessonName: 'Bài 13. Tập hợp các số nguyên' },
        { lessonCode: 'B14', lessonName: 'Bài 14. Phép cộng và phép trừ số nguyên' },
        { lessonCode: 'B15', lessonName: 'Bài 15. Quy tắc dấu ngoặc' },
        { lessonCode: 'B16', lessonName: 'Bài 16. Phép nhân số nguyên' },
        { lessonCode: 'B17', lessonName: 'Bài 17. Phép chia hết. Ước và bội của một số nguyên' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
      ],
    },
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Một số hình phẳng trong thực tiễn',
      lessons: [
        { lessonCode: 'B18', lessonName: 'Bài 18. Hình tam giác đều. Hình vuông. Hình lục giác đều' },
        { lessonCode: 'B19', lessonName: 'Bài 19. Hình chữ nhật. Hình thoi. Hình bình hành. Hình thang cân' },
        { lessonCode: 'B20', lessonName: 'Bài 20. Chu vi và diện tích của một số tứ giác đã học' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
    {
      chapterNumber: 5,
      chapterName: 'Chương 5. Tính đối xứng của hình phẳng trong tự nhiên',
      lessons: [
        { lessonCode: 'B21', lessonName: 'Bài 21. Hình có trục đối xứng' },
        { lessonCode: 'B22', lessonName: 'Bài 22. Hình có tâm đối xứng' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Phân số',
      lessons: [
        { lessonCode: 'B23', lessonName: 'Bài 23. Mở rộng phân số. Phân số bằng nhau' },
        { lessonCode: 'B24', lessonName: 'Bài 24. So sánh phân số. Hỗn số dương' },
        { lessonCode: 'B25', lessonName: 'Bài 25. Phép cộng và phép trừ phân số' },
        { lessonCode: 'B26', lessonName: 'Bài 26. Phép nhân và phép chia phân số' },
        { lessonCode: 'B27', lessonName: 'Bài 27. Hai bài toán về phân số' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
    {
      chapterNumber: 7,
      chapterName: 'Chương 7. Số thập phân',
      lessons: [
        { lessonCode: 'B28', lessonName: 'Bài 28. Số thập phân' },
        { lessonCode: 'B29', lessonName: 'Bài 29. Tính toán với số thập phân' },
        { lessonCode: 'B30', lessonName: 'Bài 30. Làm tròn và ước lượng' },
        { lessonCode: 'B31', lessonName: 'Bài 31. Một số bài toán về tỉ số và tỉ số phần trăm' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 7' },
      ],
    },
    {
      chapterNumber: 8,
      chapterName: 'Chương 8. Những hình học cơ bản',
      lessons: [
        { lessonCode: 'B32', lessonName: 'Bài 32. Điểm và đường thẳng' },
        { lessonCode: 'B33', lessonName: 'Bài 33. Điểm nằm giữa hai điểm. Tia' },
        { lessonCode: 'B34', lessonName: 'Bài 34. Đoạn thẳng. Độ dài đoạn thẳng' },
        { lessonCode: 'B35', lessonName: 'Bài 35. Trung điểm của đoạn thẳng' },
        { lessonCode: 'B36', lessonName: 'Bài 36. Góc' },
        { lessonCode: 'B37', lessonName: 'Bài 37. Số đo góc' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 8' },
      ],
    },
    {
      chapterNumber: 9,
      chapterName: 'Chương 9. Dữ liệu và xác suất thực nghiệm',
      lessons: [
        { lessonCode: 'B38', lessonName: 'Bài 38. Dữ liệu và thu thập dữ liệu' },
        { lessonCode: 'B39', lessonName: 'Bài 39. Bảng thống kê và biểu đồ tranh' },
        { lessonCode: 'B40', lessonName: 'Bài 40. Biểu đồ cột và biểu đồ cột kép' },
        { lessonCode: 'B41', lessonName: 'Bài 41. Kết quả có thể và sự kiện trong trò chơi, thí nghiệm' },
        { lessonCode: 'B42', lessonName: 'Bài 42. Xác suất thực nghiệm' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 9' },
      ],
    },
  ],
  '7': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Số hữu tỉ',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tập hợp các số hữu tỉ' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Cộng, trừ, nhân, chia số hữu tỉ' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Lũy thừa với số mũ tự nhiên của một số hữu tỉ' },
        { lessonCode: 'B4', lessonName: 'Bài 4. Thứ tự thực hiện các phép tính. Quy tắc chuyển vế' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Số thực',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Làm quen với số thập phân vô hạn tuần hoàn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Số vô tỉ. Căn bậc hai số học' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Tập hợp các số thực' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Góc và đường thẳng song song',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Góc ở vị trí đặc biệt. Tia phân giác của một góc' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hai đường thẳng song song và dấu hiệu nhận biết' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Tiên đề Euclid. Tính chất của hai đường thẳng song song' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
      ],
    },
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Tam giác bằng nhau',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tổng các góc trong một tam giác' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Các trường hợp bằng nhau của hai tam giác' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Tam giác cân. Đường trung trực của đoạn thẳng' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Tỉ lệ thức và đại lượng tỉ lệ',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tỉ lệ thức. Tính chất của dãy tỉ số bằng nhau' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Đại lượng tỉ lệ thuận và tỉ lệ nghịch' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
    {
      chapterNumber: 7,
      chapterName: 'Chương 7. Biểu thức đại số và đa thức một biến',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Biểu thức đại số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Đa thức một biến và các phép tính' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 7' },
      ],
    },
  ],
  '8': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Đa thức',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Đơn thức và đa thức nhiều biến' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Cộng, trừ, nhân, chia đa thức' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Hằng đẳng thức đáng nhớ và ứng dụng',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Các hằng đẳng thức đáng nhớ' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Phân tích đa thức thành nhân tử' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Tứ giác',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tứ giác và hình thang cân' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hình bình hành, hình chữ nhật, hình thoi, hình vuông' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
      ],
    },
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Định lí Thalès',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Định lí Thalès trong tam giác' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Đường trung bình và tính chất đường phân giác của tam giác' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Phân thức đại số',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Phân thức đại số và tính chất cơ bản' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Các phép toán với phân thức đại số' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
    {
      chapterNumber: 7,
      chapterName: 'Chương 7. Phương trình bậc nhất và hàm số bậc nhất',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Phương trình bậc nhất một ẩn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hàm số bậc nhất và đồ thị' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 7' },
      ],
    },
  ],
  '9': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Phương trình và hệ hai phương trình bậc nhất hai ẩn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Khái niệm phương trình và hệ hai phương trình bậc nhất hai ẩn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Giải hệ hai phương trình bậc nhất hai ẩn' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Giải bài toán bằng cách lập hệ phương trình' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Phương trình và bất phương trình bậc nhất một ẩn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Phương trình quy về phương trình bậc nhất một ẩn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Bất đẳng thức và bất phương trình bậc nhất một ẩn' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Căn bậc hai và căn bậc ba',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Căn bậc hai và căn thức bậc hai' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Khai căn bậc hai với phép nhân và phép chia' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Biến đổi đơn giản và rút gọn biểu thức chứa căn thức bậc hai' },
        { lessonCode: 'B4', lessonName: 'Bài 4. Căn bậc ba và căn thức bậc ba' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
      ],
    },
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Hệ thức lượng trong tam giác vuông',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tỉ số lượng giác của góc nhọn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Một số hệ thức giữa cạnh, góc trong tam giác vuông và ứng dụng' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
    {
      chapterNumber: 5,
      chapterName: 'Chương 5. Đường tròn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Mở đầu về đường tròn. Cung và dây của một đường tròn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Tiếp tuyến của đường tròn và vị trí tương đối' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Hàm số y = ax² (a ≠ 0). Phương trình bậc hai một ẩn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hàm số y = ax² (a ≠ 0)' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Phương trình bậc hai một ẩn. Định lí Viète' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
  ],
  '10': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Mệnh đề và Tập hợp',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Mệnh đề' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Tập hợp và các phép toán trên tập hợp' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Bất phương trình và hệ bất phương trình bậc nhất hai ẩn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Bất phương trình bậc nhất hai ẩn' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hệ bất phương trình bậc nhất hai ẩn' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Hệ thức lượng trong tam giác',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Giá trị lượng giác của một góc từ 0° đến 180°' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hệ thức lượng trong tam giác' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
      ],
    },
  ],
  '11': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Hàm số lượng giác và phương trình lượng giác',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Giá trị lượng giác của góc lượng giác' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hàm số lượng giác và phương trình lượng giác' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Dãy số. Cấp số cộng và cấp số nhân',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Dãy số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Cấp số cộng và cấp số nhân' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
  ],
  '12': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Tính đơn điệu và cực trị của hàm số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Giá trị lớn nhất và giá trị nhỏ nhất của hàm số' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Đường tiệm cận và khảo sát hàm số' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Nguyên hàm và Tích phân',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Nguyên hàm' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Tích phân và ứng dụng hình học' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
  ],
  TS10: [
    {
      chapterNumber: 1,
      chapterName: 'Chuyên đề Ôn thi Tuyển sinh vào 10',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Đề luyện thi Tuyển sinh vào 10 tổng hợp' },
      ],
    },
  ],
  TNTHPT: [
    {
      chapterNumber: 1,
      chapterName: 'Chuyên đề Ôn thi Tốt nghiệp THPT',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Đề luyện thi Tốt nghiệp THPT tổng hợp' },
      ],
    },
  ],
};

function stripDiacritics(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ROMAN_TO_INT: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
};

/**
 * Nhận diện phân loại tự động từ Tên file + Tiêu đề + Văn bản đầu đề theo quy tắc chặt chẽ (Section 3):
 * - Nếu nhận diện GKI / CKI / GKII / CKII -> lưu đúng loại 'periodic' (Kiểm tra định kỳ), không đổi thành ôn tập chương.
 * - Nếu nhận diện mã file (VD: D6C1B3, D6C1LTC, Toan7_C2_B1) hoặc tiêu đề Chuyên đề / Chương / Bài -> ánh xạ vào Danh mục thống nhất.
 * - Nếu không chắc chắn trường nào -> để trống / 'unclassified' ("Chưa phân loại"), tuyệt đối không tự đoán.
 */
export function detectExamClassification(params: {
  filename: string;
  relativePath?: string;
  headerAndTitleText: string;
  catalog?: CurriculumMap;
}): ExamClassification {
  const catalog = params.catalog || DEFAULT_CURRICULUM_CATALOG;
  const stem = (params.filename.split(/[\\/]/).pop() || params.filename).replace(/\.docx$/i, '');
  const relContext = (params.relativePath || '').replace(/\.docx$/i, '');
  const docCombined = `${stem}\n${params.headerAndTitleText}`;
  const fullCombined = `${relContext}\n${docCombined}`;

  let grade = '';
  let contentCategory: ContentCategory = 'unclassified';
  let periodicTerm: PeriodicTerm | null = null;
  let chapterName: string | null = null;
  let lessonName: string | null = null;

  // 1. Detect Grade (including TS10 and TNTHPT):
  // Priority: Explicit [KHỐI: X] -> TS10 / TNTHPT keywords -> structured filename code (D6C1B1) -> explicit TOÁN/KHỐI/LỚP inside document header -> folder path fallback
  const explicitGradeTag = docCombined.match(/\[\s*KHỐI\s*:\s*(TS10|TNTHPT|1[0-2]|[6-9])\s*\]/i);
  const isTs10 =
    /(?:^|[\s_\-/\\])TS\s*10(?:$|[\s_\-/\\])|TUYỂN\s*SINH\s*(?:VÀO\s*)?(?:LỚP\s*)?10\b|ÔN\s*THI\s*VÀO\s*(?:LỚP\s*)?10\b/i.test(
      fullCombined
    );
  const isTnThpt =
    /(?:^|[\s_\-/\\])TN\s*THPT(?:$|[\s_\-/\\])|TỐT\s*NGHIỆP\s*THPT\b|THPT\s*QUỐC\s*GIA\b/i.test(
      fullCombined
    );
  const fileCodeMatch = stem.match(
    /^(?:[ĐDSHT]|TOAN|DE)?[_\-\s]*(1[0-2]|[6-9])[_\-\s]*C(\d{1,2})[_\-\s]*(?:B(\d{1,2})|(LTC|OTC|ONTAP))?\b/i
  );
  const textGradeMatch = docCombined.match(/\b(?:TOÁN|KHỐI|LỚP)\s*(1[0-2]|[6-9])\b/i);
  const folderGradeMatch = relContext.match(/\b(?:TOÁN|TOAN|KHỐI|KHOI|LỚP|LOP)[_\-\s]*(1[0-2]|[6-9])\b/i);

  if (explicitGradeTag) {
    grade = explicitGradeTag[1].toUpperCase();
  } else if (isTs10) {
    grade = 'TS10';
  } else if (isTnThpt) {
    grade = 'TNTHPT';
  } else if (fileCodeMatch) {
    grade = fileCodeMatch[1];
  } else if (textGradeMatch) {
    grade = textGradeMatch[1];
  } else if (folderGradeMatch) {
    grade = folderGradeMatch[1];
  }

  // 2. Check Periodic Exam (GKI, CKI, GKII, CKII) — also recognizes folder names like "26_27_CKI", "25_26_GKI"
  if (
    /(?:^|[\s_\-/\\])GK\s*II(?:$|[\s_\-/\\])|(?:^|[\s_\-/\\])GK\s*2(?:$|[\s_\-/\\])|GIỮA\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:II|2)\b/i.test(
      fullCombined
    )
  ) {
    contentCategory = 'periodic';
    periodicTerm = 'GKII';
  } else if (
    /(?:^|[\s_\-/\\])CK\s*II(?:$|[\s_\-/\\])|(?:^|[\s_\-/\\])CK\s*2(?:$|[\s_\-/\\])|CUỐI\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:II|2)\b/i.test(
      fullCombined
    ) ||
    (/HỌC\s*K[ÌỲ]\s*(?:II|2)\b/i.test(fullCombined) &&
      /KIỂM\s*TRA|ĐỀ\s*THI|ĐỀ\s*ÔN\s*TẬP\s*KIỂM\s*TRA|ĐỊNH\s*K[ÌỲ]/i.test(fullCombined))
  ) {
    contentCategory = 'periodic';
    periodicTerm = 'CKII';
  } else if (
    /(?:^|[\s_\-/\\])GK\s*I(?:$|[\s_\-/\\])|(?:^|[\s_\-/\\])GK\s*1(?:$|[\s_\-/\\])|GIỮA\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:I|1)\b/i.test(
      fullCombined
    )
  ) {
    contentCategory = 'periodic';
    periodicTerm = 'GKI';
  } else if (
    /(?:^|[\s_\-/\\])CK\s*I(?:$|[\s_\-/\\])|(?:^|[\s_\-/\\])CK\s*1(?:$|[\s_\-/\\])|CUỐI\s*(?:HỌC\s*)?K[ÌỲ]\s*(?:I|1)\b/i.test(
      fullCombined
    )
  ) {
    contentCategory = 'periodic';
    periodicTerm = 'CKI';
  }

  if (contentCategory === 'periodic') {
    return {
      subject: 'Toán',
      grade,
      contentCategory,
      periodicTerm,
      chapterName: null,
      lessonName: null,
    };
  }

  // 3. Regular Review ("Ôn tập thường xuyên"): map strictly against Unified Catalog for that Grade
  const gradeChapters: CurriculumChapter[] = grade ? catalog[grade] || [] : [];

  // 3A. Match from structured filename code like D6C1B1..D6C1B7, D6C1LTC
  if (fileCodeMatch && gradeChapters.length > 0) {
    const chapNum = Number(fileCodeMatch[2]);
    const lesNumStr = fileCodeMatch[3];
    const isLtc = Boolean(fileCodeMatch[4]);

    const foundChap = gradeChapters.find((c) => c.chapterNumber === chapNum);
    if (foundChap) {
      contentCategory = 'regular';
      chapterName = foundChap.chapterName;
      if (isLtc) {
        const ltcLesson = foundChap.lessons.find((l) => l.lessonCode.toUpperCase() === 'LTC');
        if (ltcLesson) lessonName = ltcLesson.lessonName;
      } else if (lesNumStr) {
        const codeTarget = `B${Number(lesNumStr)}`;
        const foundLes =
          foundChap.lessons.find((l) => l.lessonCode.toUpperCase() === codeTarget) ||
          foundChap.lessons[Number(lesNumStr) - 1];
        if (foundLes) lessonName = foundLes.lessonName;
      }
    }
  }

  // 3B. Match from explicit tags [CHƯƠNG: ...] [BÀI: ...] or text "Chương I...", "CHUYÊN ĐỀ: <tên bài>"
  if (!chapterName && gradeChapters.length > 0) {
    const chapTextMatch = docCombined.match(
      /\bCHƯƠNG\s*(I{1,3}V?|VI{0,3}|IX|X|\d{1,2})\b/i
    );
    if (chapTextMatch) {
      const rawToken = chapTextMatch[1].toLowerCase();
      const cNum = ROMAN_TO_INT[rawToken] || Number(rawToken);
      const foundChap = gradeChapters.find((c) => c.chapterNumber === cNum);
      if (foundChap) {
        contentCategory = 'regular';
        chapterName = foundChap.chapterName;
      }
    }
  }

  // Match lesson title against unified catalog lesson titles (exact normalized title substring)
  if (gradeChapters.length > 0 && !lessonName) {
    const normDoc = stripDiacritics(params.headerAndTitleText);
    const candidateChapters = chapterName
      ? gradeChapters.filter((c) => c.chapterName === chapterName)
      : gradeChapters;

    for (const ch of candidateChapters) {
      for (const les of ch.lessons) {
        // Strip "Bài X." prefix when comparing topic name like "CHUYÊN ĐỀ: TẬP HỢP"
        const cleanLesTitle = les.lessonName.replace(/^Bài\s*\d+\s*[.:]\s*/i, '').trim();
        const normLes = stripDiacritics(cleanLesTitle);
        if (normLes.length >= 6 && normDoc.includes(normLes)) {
          contentCategory = 'regular';
          chapterName = ch.chapterName;
          lessonName = les.lessonName;
          break;
        }
      }
      if (lessonName) break;
    }
  }

  // Also check explicit "CHUYÊN ĐỀ" / "ÔN TẬP" / "BÀI TẬP" marker if chapter matched
  if (!chapterName && /\b(?:CHUYÊN\s*ĐỀ|PHIẾU\s*HỌC\s*TẬP|BÀI\s*TẬP)\b/i.test(docCombined)) {
    // Recognizes it's regular practice, but leaves chapterName/lessonName null for teacher to pick from catalog rather than guessing!
    contentCategory = 'regular';
  }

  return {
    subject: 'Toán',
    grade,
    contentCategory,
    periodicTerm: null,
    chapterName,
    lessonName,
  };
}
