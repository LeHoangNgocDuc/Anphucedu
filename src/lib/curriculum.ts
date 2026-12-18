import { VERIFIED_PPCT_CATALOG } from './ppct-data';
import type {
  ContentCategory,
  CurriculumChapter,
  CurriculumLesson,
  CurriculumMap,
  ExamClassification,
  GradeCurriculumMeta,
  PeriodicTerm,
} from './types';

/**
 * Danh mục cơ sở (dùng cho các khối chưa có PPCT chính khóa đầy đủ trên đĩa: Toán 6, Toán 8, TS10, TNTHPT).
 * Các khối đã có PPCT xác nhận (Toán 7, 9, 10, 11, 12) được nạp trực tiếp từ VERIFIED_PPCT_CATALOG.
 */
const LEGACY_BASE_CATALOG: CurriculumMap = {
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
      chapterNumber: 5,
      chapterName: 'Chương 5. Thu thập và biểu diễn dữ liệu',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Thu thập và phân loại dữ liệu' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Biểu đồ hình quạt tròn' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Biểu đồ đoạn thẳng' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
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
    {
      chapterNumber: 8,
      chapterName: 'Chương 8. Làm quen với biến cố và xác suất của biến cố',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Làm quen với biến cố' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Làm quen với xác suất của biến cố' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 8' },
      ],
    },
    {
      chapterNumber: 9,
      chapterName: 'Chương 9. Quan hệ giữa các yếu tố trong một tam giác',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Quan hệ giữa góc và cạnh đối diện. Bất đẳng thức tam giác' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Sự đồng quy của ba đường trung tuyến, ba đường phân giác' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Sự đồng quy của ba đường trung trực, ba đường cao' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 9' },
      ],
    },
    {
      chapterNumber: 10,
      chapterName: 'Chương 10. Một số hình khối trong thực tiễn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hình hộp chữ nhật và hình lập phương' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hình lăng trụ đứng tam giác và hình lăng trụ đứng tứ giác' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 10' },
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
      chapterNumber: 5,
      chapterName: 'Chương 5. Dữ liệu và biểu đồ',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Thu thập và phân loại dữ liệu' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Biểu diễn dữ liệu bằng bảng, biểu đồ' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Phân tích số liệu thống kê dựa vào biểu đồ' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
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
    {
      chapterNumber: 8,
      chapterName: 'Chương 8. Mở đầu về tính xác suất của biến cố',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Kết quả có thể và kết quả thuận lợi' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Cách tính xác suất của biến cố bằng tỉ số' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Mối liên hệ giữa xác suất thực nghiệm với xác suất và ứng dụng' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 8' },
      ],
    },
    {
      chapterNumber: 9,
      chapterName: 'Chương 9. Tam giác đồng dạng',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hai tam giác đồng dạng và ba trường hợp đồng dạng' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Định lí Pythagore và ứng dụng' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Các trường hợp đồng dạng của hai tam giác vuông' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 9' },
      ],
    },
    {
      chapterNumber: 10,
      chapterName: 'Chương 10. Một số hình khối trong thực tiễn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hình chóp tam giác đều' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hình chóp tứ giác đều' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 10' },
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
        { lessonCode: 'B3', lessonName: 'Bài 3. Góc ở tâm, góc nội tiếp. Độ dài cung tròn và diện tích hình quạt' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Hàm số y = ax² (a ≠ 0). Phương trình bậc hai một ẩn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hàm số y = ax² (a ≠ 0)' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Phương trình bậc hai một ẩn. Định lí Viète' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Giải bài toán bằng cách lập phương trình bậc hai' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
    {
      chapterNumber: 7,
      chapterName: 'Chương 7. Tần số và tần số tương đối',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Bảng tần số và biểu đồ tần số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Bảng tần số tương đối và biểu đồ tần số tương đối' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Bảng tần số, tần số tương đối ghép nhóm và biểu đồ' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 7' },
      ],
    },
    {
      chapterNumber: 8,
      chapterName: 'Chương 8. Xác suất của biến cố trong một số mô hình xác suất đơn giản',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Không gian mẫu và biến cố' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Xác suất của biến cố' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 8' },
      ],
    },
    {
      chapterNumber: 9,
      chapterName: 'Chương 9. Đường tròn ngoại tiếp và đường tròn nội tiếp',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Đường tròn ngoại tiếp và đường tròn nội tiếp của một tam giác' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Tứ giác nội tiếp' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Đa giác đều' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 9' },
      ],
    },
    {
      chapterNumber: 10,
      chapterName: 'Chương 10. Một số hình khối trong thực tiễn',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hình trụ và hình nón' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hình cầu' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 10' },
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
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Vectơ',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Các khái niệm mở đầu về vectơ' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Tổng và hiệu của hai vectơ' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Tích của một vectơ với một số. Tích vô hướng của hai vectơ' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
    {
      chapterNumber: 5,
      chapterName: 'Chương 5. Các số đặc trưng của mẫu số liệu không ghép nhóm',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Số gần đúng và sai số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Các số đặc trưng đo xu thế trung tâm' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Các số đặc trưng đo độ phân tán' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Hàm số, đồ thị và ứng dụng',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hàm số và đồ thị' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hàm số bậc hai' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Dấu của tam thức bậc hai và bất phương trình bậc hai một ẩn' },
        { lessonCode: 'B4', lessonName: 'Bài 4. Phương trình quy về phương trình bậc hai' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
    {
      chapterNumber: 7,
      chapterName: 'Chương 7. Phương pháp tọa độ trong mặt phẳng',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Phương trình đường thẳng' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Đường tròn trong mặt phẳng tọa độ' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Ba đường conic' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 7' },
      ],
    },
    {
      chapterNumber: 8,
      chapterName: 'Chương 8. Đại số tổ hợp',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Quy tắc đếm' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hoán vị, chỉnh hợp và tổ hợp' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Nhị thức Newton' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 8' },
      ],
    },
    {
      chapterNumber: 9,
      chapterName: 'Chương 9. Tính xác suất theo định nghĩa cổ điển',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Biến cố và định nghĩa cổ điển của xác suất' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Thực hành tính xác suất theo định nghĩa cổ điển' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 9' },
      ],
    },
  ],
  '11': [
    {
      chapterNumber: 1,
      chapterName: 'Chương 1. Hàm số lượng giác và phương trình lượng giác',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Giá trị lượng giác của góc lượng giác' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Công thức lượng giác' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Hàm số lượng giác và phương trình lượng giác' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 1' },
      ],
    },
    {
      chapterNumber: 2,
      chapterName: 'Chương 2. Dãy số. Cấp số cộng và cấp số nhân',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Dãy số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Cấp số cộng' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Cấp số nhân' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Mẫu số liệu ghép nhóm' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Các số đặc trưng đo xu thế trung tâm' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
      ],
    },
    {
      chapterNumber: 4,
      chapterName: 'Chương 4. Quan hệ song song trong không gian',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Đường thẳng và mặt phẳng trong không gian' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hai đường thẳng song song. Đường thẳng và mặt phẳng song song' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Hai mặt phẳng song song. Phép chiếu song song' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 4' },
      ],
    },
    {
      chapterNumber: 5,
      chapterName: 'Chương 5. Giới hạn. Hàm số liên tục',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Giới hạn của dãy số' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Giới hạn của hàm số' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Hàm số liên tục' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Hàm số mũ và hàm số lôgarit',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Phép tính lũy thừa và lôgarit' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hàm số mũ và hàm số lôgarit' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Phương trình, bất phương trình mũ và lôgarit' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
      ],
    },
    {
      chapterNumber: 7,
      chapterName: 'Chương 7. Quan hệ vuông góc trong không gian',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Hai đường thẳng vuông góc. Đường thẳng vuông góc với mặt phẳng' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hai mặt phẳng vuông góc. Khoảng cách trong không gian' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Thể tích khối chóp, khối lăng trụ' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 7' },
      ],
    },
    {
      chapterNumber: 8,
      chapterName: 'Chương 8. Các quy tắc tính xác suất',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Biến cố hợp, biến cố giao, biến cố độc lập' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Công thức cộng xác suất và công thức nhân xác suất' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 8' },
      ],
    },
    {
      chapterNumber: 9,
      chapterName: 'Chương 9. Đạo hàm',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Định nghĩa và ý nghĩa của đạo hàm' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Các quy tắc tính đạo hàm. Đạo hàm cấp hai' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 9' },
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
      chapterNumber: 2,
      chapterName: 'Chương 2. Vectơ và hệ trục tọa độ trong không gian',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Vectơ trong không gian' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Hệ trục tọa độ trong không gian' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Biểu thức tọa độ của các phép toán vectơ' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 2' },
      ],
    },
    {
      chapterNumber: 3,
      chapterName: 'Chương 3. Các số đặc trưng đo mức độ phân tán của mẫu số liệu ghép nhóm',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Khoảng biến thiên và khoảng tứ phân vị' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Phương sai và độ lệch chuẩn' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 3' },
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
    {
      chapterNumber: 5,
      chapterName: 'Chương 5. Phương pháp tọa độ trong không gian',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Phương trình mặt phẳng' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Phương trình đường thẳng trong không gian' },
        { lessonCode: 'B3', lessonName: 'Bài 3. Công thức tính góc trong không gian. Phương trình mặt cầu' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 5' },
      ],
    },
    {
      chapterNumber: 6,
      chapterName: 'Chương 6. Xác suất có điều kiện',
      lessons: [
        { lessonCode: 'B1', lessonName: 'Bài 1. Xác suất có điều kiện' },
        { lessonCode: 'B2', lessonName: 'Bài 2. Công thức xác suất toàn phần và công thức Bayes' },
        { lessonCode: 'LTC', lessonName: 'Ôn tập & Luyện tập chung Chương 6' },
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

function attachStableCurriculumIds(grade: string, chapters: CurriculumChapter[], verified: boolean): CurriculumChapter[] {
  const prefix = grade === 'TS10' || grade === 'TNTHPT' ? grade : `M${grade}`;
  return chapters.map((ch) => {
    const chId = ch.chapterId || `${prefix}-C${String(ch.chapterNumber).padStart(2, '0')}`;
    return {
      ...ch,
      chapterId: chId,
      ppctVerified: ch.ppctVerified ?? verified,
      lessons: ch.lessons.map((les, idx) => {
        const cleanCode = (les.lessonCode || `L${idx + 1}`).toUpperCase().replace(/[^A-Z0-9_]/g, '');
        return {
          ...les,
          lessonId: les.lessonId || `${chId}-${cleanCode}`,
          lessonType:
            les.lessonType ||
            (/^BTCC|LTC/i.test(cleanCode) ? 'review' : /^HDTN/i.test(cleanCode) ? 'activity' : grade === 'TS10' || grade === 'TNTHPT' ? 'topic' : 'sgk'),
        };
      }),
    };
  });
}

export const DEFAULT_GRADE_CURRICULUM_META: Record<string, GradeCurriculumMeta> = {
  '6': {
    grade: '6',
    curriculumId: 'KNTT_TOAN_6_PENDING',
    title: 'Toán 6',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: false,
    ppctStatusLabel: 'Chưa có PPCT được xác nhận',
    ppctSource: 'Mục lục KNTT hiện hành (chưa có KHDH 140 tiết chính khóa trên đĩa; mới có PPCT dạy thêm 1. Toan 6.docx)',
    warningNote: 'Giữ nguyên cấu trúc hiện hành để bảo vệ 8 đề Chương 1 đang xuất bản. Vui lòng tải lên PPCT chính thức Toán 6 để chuẩn hóa.',
  },
  '7': {
    grade: '7',
    curriculumId: 'KNTT_TOAN_7_2627',
    title: 'Toán 7',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: true,
    ppctStatusLabel: 'Đã xác nhận PPCT',
    ppctSource: 'KHDH Toán 7(26-27)-chia theo tuần.pdf (140 tiết Toán, Tuần 1–35)',
  },
  '8': {
    grade: '8',
    curriculumId: 'KNTT_TOAN_8_PENDING',
    title: 'Toán 8',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: false,
    ppctStatusLabel: 'Chưa có PPCT được xác nhận',
    ppctSource: 'Danh mục hiện hành (chưa có KHDH 140 tiết chính khóa trên đĩa; mới có PPCT dạy thêm 3. Toan 8.docx)',
    warningNote: 'Chưa có PPCT được xác nhận. Không tự suy đoán SGK; giáo viên có thể tải lên tệp PPCT Toán 8.',
  },
  '9': {
    grade: '9',
    curriculumId: 'KNTT_TOAN_9_2627',
    title: 'Toán 9',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: true,
    ppctStatusLabel: 'Đã xác nhận PPCT',
    ppctSource: 'KHDH Toán 9(26-27)-chia theo tuần.pdf (140 tiết Toán, Tuần 1–35)',
  },
  '10': {
    grade: '10',
    curriculumId: 'KNTT_TOAN_10_KHDH',
    title: 'Toán 10',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: true,
    ppctStatusLabel: 'Đã xác nhận PPCT',
    ppctSource: 'PPCT/4. Toan 10.docx & PPCT/5. Toan THPT.docx (Bảng 5–6, Bài 1–27, Tuần 1–35)',
  },
  '11': {
    grade: '11',
    curriculumId: 'KNTT_TOAN_11_KHDH',
    title: 'Toán 11',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: true,
    ppctStatusLabel: 'Đã xác nhận PPCT',
    ppctSource: 'PPCT/5. Toan THPT.docx (Bảng 3–4, Bài 1–33, Tuần 1–35; tên tiêu đề Chương theo KNTT hiện hành)',
  },
  '12': {
    grade: '12',
    curriculumId: 'KNTT_TOAN_12_KHDH',
    title: 'Toán 12',
    bookSeries: 'Kết nối tri thức với cuộc sống',
    schoolYear: '2026-2027',
    ppctVerified: true,
    ppctStatusLabel: 'Đã xác nhận PPCT',
    ppctSource: 'PPCT/5. Toan THPT.docx (Bảng 1–2, Bài 1–19, Tuần 1–35; tên tiêu đề Chương theo KNTT hiện hành)',
  },
  TS10: {
    grade: 'TS10',
    curriculumId: 'ANPHUC_TS10_SPEC',
    title: 'Tuyển sinh vào 10',
    bookSeries: 'Chuyên đề ôn thi',
    schoolYear: '2026-2027',
    ppctVerified: false,
    ppctStatusLabel: 'Chưa có PPCT được xác nhận',
    ppctSource: 'Nhóm luyện thi tuyển sinh vào lớp 10 (giữ nguyên cấu trúc chuyên đề)',
    warningNote: 'Nhóm chuyên đề ôn thi tuyển sinh lớp 10; không thuộc PPCT SGK chính khóa.',
  },
  TNTHPT: {
    grade: 'TNTHPT',
    curriculumId: 'ANPHUC_TNTHPT_SPEC',
    title: 'Tốt nghiệp THPT',
    bookSeries: 'Chuyên đề ôn thi',
    schoolYear: '2026-2027',
    ppctVerified: false,
    ppctStatusLabel: 'Chưa có PPCT được xác nhận',
    ppctSource: 'Nhóm luyện thi Tốt nghiệp THPT (giữ nguyên cấu trúc chuyên đề)',
    warningNote: 'Nhóm chuyên đề ôn thi Tốt nghiệp THPT; không thuộc PPCT SGK chính khóa.',
  },
};

export const DEFAULT_CURRICULUM_CATALOG: CurriculumMap = {
  '6': attachStableCurriculumIds('6', LEGACY_BASE_CATALOG['6'], false),
  '7': attachStableCurriculumIds('7', VERIFIED_PPCT_CATALOG['7'], true),
  '8': attachStableCurriculumIds('8', LEGACY_BASE_CATALOG['8'], false),
  '9': attachStableCurriculumIds('9', VERIFIED_PPCT_CATALOG['9'], true),
  '10': attachStableCurriculumIds('10', VERIFIED_PPCT_CATALOG['10'], true),
  '11': attachStableCurriculumIds('11', VERIFIED_PPCT_CATALOG['11'], true),
  '12': attachStableCurriculumIds('12', VERIFIED_PPCT_CATALOG['12'], true),
  TS10: attachStableCurriculumIds('TS10', LEGACY_BASE_CATALOG.TS10, false),
  TNTHPT: attachStableCurriculumIds('TNTHPT', LEGACY_BASE_CATALOG.TNTHPT, false),
};

export function getDefaultGradeCurriculumMeta(grade: string): GradeCurriculumMeta {
  const norm = normalizeGradeCode(grade);
  return (
    DEFAULT_GRADE_CURRICULUM_META[norm] || {
      grade: norm,
      curriculumId: `CUSTOM_${norm}`,
      title: norm ? `Toán ${norm}` : 'Chưa phân khối',
      bookSeries: 'Tùy chỉnh',
      schoolYear: '2026-2027',
      ppctVerified: false,
      ppctStatusLabel: 'Chưa có PPCT được xác nhận',
      ppctSource: 'Chưa có nguồn PPCT xác nhận',
    }
  );
}

export function normalizeGradeCode(raw: string): string {
  const t = (raw || '').trim().toUpperCase();
  if (t === 'TNTHPTQG') return 'TNTHPT';
  return t;
}

export function extractGradeFromClassName(className: string): string {
  const upper = (className || '').trim().toUpperCase();
  if (!upper) return '';
  if (upper.startsWith('TS10')) return 'TS10';
  if (upper.startsWith('TNTHPT')) return 'TNTHPT';
  const m = upper.match(/^(1[0-2]|[6-9])\b|^(1[0-2]|[6-9])[A-Z]/);
  return m ? m[1] || m[2] : '';
}

export function stripDiacritics(s: string): string {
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

export function resolveCurriculumIds(params: {
  catalog: CurriculumMap;
  grade: string;
  chapterId?: string | null;
  chapterName?: string | null;
  lessonId?: string | null;
  lessonName?: string | null;
}): {
  curriculumId: string;
  chapterId: string | null;
  chapterName: string | null;
  lessonId: string | null;
  lessonName: string | null;
  exactChapterMatch: boolean;
  exactLessonMatch: boolean;
} {
  const grade = normalizeGradeCode(params.grade);
  const meta = getDefaultGradeCurriculumMeta(grade);
  const chapters = params.catalog[grade] || [];

  const targetChId = (params.chapterId || '').trim();
  const targetChName = (params.chapterName || '').trim();
  const targetLesId = (params.lessonId || '').trim();
  const targetLesName = (params.lessonName || '').trim();

  let matchedCh: CurriculumChapter | undefined;
  if (targetChId) {
    matchedCh = chapters.find((c) => c.chapterId === targetChId);
  }
  if (!matchedCh && targetChName) {
    const low = targetChName.toLowerCase();
    matchedCh = chapters.find((c) => c.chapterName.toLowerCase() === low);
    if (!matchedCh) {
      const m = targetChName.match(/chương\s*(i{1,3}v?|vi{0,3}|ix|x|\d{1,2})/i);
      if (m) {
        const cNum = ROMAN_TO_INT[m[1].toLowerCase()] || Number(m[1]);
        matchedCh = chapters.find((c) => c.chapterNumber === cNum);
      }
    }
  }

  let matchedLes: CurriculumLesson | undefined;
  if (matchedCh) {
    if (targetLesId) {
      matchedLes = matchedCh.lessons.find((l) => l.lessonId === targetLesId);
    }
    if (!matchedLes && targetLesName) {
      const lowL = targetLesName.toLowerCase();
      matchedLes = matchedCh.lessons.find((l) => l.lessonName.toLowerCase() === lowL);
      if (!matchedLes) {
        const normL = stripDiacritics(targetLesName.replace(/^Bài\s*\d+\s*[.:]\s*/i, ''));
        if (normL.length >= 4) {
          matchedLes = matchedCh.lessons.find((l) => {
            const normCanon = stripDiacritics(l.lessonName.replace(/^Bài\s*\d+\s*[.:]\s*/i, ''));
            return normCanon === normL;
          });
        }
      }
    }
  }

  return {
    curriculumId: meta.curriculumId,
    chapterId: matchedCh?.chapterId || (targetChId || null),
    chapterName: matchedCh?.chapterName || (targetChName || null),
    lessonId: matchedLes?.lessonId || (targetLesId || null),
    lessonName: matchedLes?.lessonName || (targetLesName || null),
    exactChapterMatch: Boolean(matchedCh),
    exactLessonMatch: Boolean(matchedLes),
  };
}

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

  // 1. Detect Grade (including TS10 and TNTHPT / TNTHPTQG):
  // Priority: Explicit [KHỐI: X] -> TS10 / TNTHPT keywords -> structured filename code (D6C1B1) -> explicit TOÁN/KHỐI/LỚP inside document header -> folder path fallback
  const explicitGradeTag = docCombined.match(
    /\[\s*KHỐI\s*:\s*(TS10|TNTHPT(?:QG)?|1[0-2]|[6-9])\s*\]/i
  );
  const isTs10 =
    /(?:^|[\s_\-/\\])TS\s*10(?:$|[\s_\-/\\])|TUYỂN\s*SINH\s*(?:VÀO\s*)?(?:LỚP\s*)?10\b|ÔN\s*THI\s*VÀO\s*(?:LỚP\s*)?10\b/i.test(
      fullCombined
    );
  const isTnThpt =
    /(?:^|[\s_\-/\\])TN\s*THPT(?:\s*QG)?(?:$|[\s_\-/\\])|TỐT\s*NGHIỆP\s*THPT\b|THPT\s*QUỐC\s*GIA\b/i.test(
      fullCombined
    );
  const fileCodeMatch = stem.match(
    /^(?:[ĐDSHT]|TOAN|DE)?[_\-\s]*(1[0-2]|[6-9])[_\-\s]*C(\d{1,2})[_\-\s]*(?:B(\d{1,2})|(LTC|BTCC|OTC|ONTAP))?\b/i
  );
  const textGradeMatch = docCombined.match(/\b(?:TOÁN|KHỐI|LỚP)\s*(1[0-2]|[6-9])\b/i);
  const folderGradeMatch = relContext.match(/\b(?:TOÁN|TOAN|KHỐI|KHOI|LỚP|LOP)[_\-\s]*(1[0-2]|[6-9])\b/i);

  if (explicitGradeTag) {
    const rawTag = explicitGradeTag[1].toUpperCase();
    grade = rawTag === 'TNTHPTQG' ? 'TNTHPT' : rawTag;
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
    const meta = grade ? getDefaultGradeCurriculumMeta(grade) : null;
    return {
      subject: 'Toán',
      grade,
      contentCategory,
      periodicTerm,
      chapterName: null,
      lessonName: null,
      curriculumId: meta?.curriculumId || null,
      chapterId: null,
      lessonId: null,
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
        const ltcLesson = foundChap.lessons.find((l) => {
          const code = l.lessonCode.toUpperCase();
          return code === 'LTC' || code === 'BTCC';
        });
        if (ltcLesson) lessonName = ltcLesson.lessonName;
      } else if (lesNumStr) {
        const codeTarget = `B${Number(lesNumStr)}`;
        const idxFallback = Number(lesNumStr) - 1;
        const foundLes =
          foundChap.lessons.find((l) => l.lessonCode.toUpperCase() === codeTarget) ||
          (idxFallback >= 0 && idxFallback < foundChap.lessons.length ? foundChap.lessons[idxFallback] : undefined);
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

  const resolved = resolveCurriculumIds({
    catalog,
    grade,
    chapterName,
    lessonName,
  });

  return {
    subject: 'Toán',
    grade,
    contentCategory,
    periodicTerm: null,
    chapterName: resolved.chapterName,
    lessonName: resolved.lessonName,
    curriculumId: grade ? resolved.curriculumId : null,
    chapterId: resolved.chapterId,
    lessonId: resolved.lessonId,
  };
}
