// Danh mục bài ôn tập. Sửa file này để thêm/bớt môn, chủ đề, bài.
// "id" của mỗi bài phải cố định, vì kết quả làm bài được lưu theo id.
export const CATALOG = [
  {
    id: 'sinhly', name: 'Sinh lý', topics: [
      { name: 'Máu', lessons: [
        { id: 'sl01', name: 'Sinh lý hồng cầu - Nhóm máu' },
        { id: 'sl02', name: 'Sinh lý tiểu cầu và sự cầm máu' },
      ]},
      { name: 'Tim mạch', lessons: [
        { id: 'sl03', name: 'Hoạt động điện của tim' },
        { id: 'sl04', name: 'Chức năng bơm máu của tim' },
        { id: 'sl05', name: 'Điều hòa hoạt động tim' },
      ]},
      { name: 'Hô hấp', lessons: [
        { id: 'sl06', name: 'Cơ học hô hấp' },
        { id: 'sl07', name: 'Trao đổi khí tại phổi' },
        { id: 'sl08', name: 'Chuyên chở khí trong máu' },
      ]},
      { name: 'Thận', lessons: [
        { id: 'sl09', name: 'Chức năng tạo nước tiểu và bài xuất các sản phẩm chuyển hóa' },
        { id: 'sl10', name: 'Chức năng nội tiết của thận' },
      ]},
      { name: 'Tiêu hóa', lessons: [
        { id: 'sl11', name: 'Tiêu hóa ở dạ dày' },
        { id: 'sl12', name: 'Tiêu hóa ở ruột non' },
      ]},
      { name: 'Nội tiết', lessons: [
        { id: 'sl13', name: 'Khái quát về hoạt động của hệ nội tiết' },
        { id: 'sl14', name: 'Sinh lý tuyến giáp' },
        { id: 'sl15', name: 'Sinh lý tuyến tụy nội tiết' },
      ]},
      { name: 'Thần kinh', lessons: [
        { id: 'sl16', name: 'Sinh lý tủy gai' },
        { id: 'sl17', name: 'Sinh lý hệ thần kinh tự chủ' },
      ]},
    ],
  },
  {
    id: 'nhi', name: 'Nhi', topics: [
      { name: 'Phát triển và dinh dưỡng', lessons: [
        { id: 'nh00', name: 'Phát triển tâm thần vận động ở trẻ em' },
        { id: 'nh06', name: 'Nhu cầu dinh dưỡng trẻ em' },
        { id: 'nh07', name: 'Suy dinh dưỡng trẻ em' },
      ]},
      { name: 'Phòng bệnh', lessons: [
        { id: 'nh02', name: 'Tiêm chủng' },
      ]},
      { name: 'Hô hấp', lessons: [
        { id: 'nh03', name: 'Viêm phổi' },
        { id: 'nh04', name: 'Hen trẻ em' },
        { id: 'nh05', name: 'Viêm phổi kéo dài ở trẻ em' },
      ]},
      { name: 'Tiêu hóa', lessons: [
        { id: 'nh08', name: 'Tiêu chảy cấp' },
      ]},
      { name: 'Huyết học', lessons: [
        { id: 'nh09', name: 'Thiếu máu thiếu sắt' },
        { id: 'nh10', name: 'Bệnh giảm tiểu cầu' },
        { id: 'nh11', name: 'Bệnh thalassemia' },
      ]},
      { name: 'Thận', lessons: [
        { id: 'nh12', name: 'Hội chứng thận hư ở trẻ em' },
        { id: 'nh13', name: 'Viêm cầu thận cấp' },
      ]},
      { name: 'Sơ sinh', lessons: [
        { id: 'nh14', name: 'Hội chứng vàng da ở trẻ sơ sinh' },
        { id: 'nh15', name: 'Nhiễm khuẩn sơ sinh' },
      ]},
      { name: 'Tim mạch', lessons: [
        { id: 'nh16', name: 'Thông liên thất' },
        { id: 'nh17', name: 'Thông liên nhĩ' },
      ]},
      { name: 'Thần kinh', lessons: [
        { id: 'nh01', name: 'Co giật ở trẻ em' },
        { id: 'nh18', name: 'Viêm màng não ở trẻ em' },
      ]},
      { name: 'Cấp cứu', lessons: [
        { id: 'nh19', name: 'Chẩn đoán và xử trí sốc ở trẻ em' },
      ]},
    ],
  },
];

export function findLesson(id) {
  for (const s of CATALOG) for (const t of s.topics) for (const l of t.lessons)
    if (l.id === id) return { subject: s, topic: t, lesson: l };
  return null;
}
