# Ôn tập

App làm bài trắc nghiệm và điền khuyết (Sinh lý, Nhi), dùng trên máy tính và điện thoại.

- Trang web tĩnh (GitHub Pages), dữ liệu lưu trên Firebase Firestore, đăng nhập bằng email + mật khẩu riêng (nhập 1 lần mỗi máy).
- Chưa điền `config.js` thì app chạy **chế độ thử**: dữ liệu chỉ lưu trên trình duyệt đang dùng.

## Thêm bài

1. Chụp ảnh phiếu đáp án ClassIn, đưa cho Gemini kèm câu lệnh trong màn hình **Thêm câu hỏi** (nút "Chép câu lệnh").
2. Dán kết quả vào ô, hoặc lưu ra Word rồi bấm **Tải file Word**.
3. Xem lại phần "Đọc được … câu", sửa câu có dấu ⚠, rồi **Lưu**.

Định dạng chuẩn: xem `mau/nhi-tieu-chay-cap.txt`.

## Các file

| File | Nội dung |
|---|---|
| `index.html`, `style.css`, `app.js` | Giao diện |
| `catalog.js` | Danh mục Môn > Chủ đề > Bài (sửa ở đây để thêm bài) |
| `parser.js` | Đọc định dạng chuẩn |
| `store.js`, `config.js` | Lưu trữ Firebase / chế độ thử |
| `firestore.rules` | Luật bảo mật Firestore (dán vào Firebase console) |
| `vendor/` | Firebase JS SDK 13.5.1 (đóng gói sẵn), mammoth 1.13.1 (đọc .docx) |

## Cài Firebase (1 lần)

1. https://console.firebase.google.com > Add project (tắt Google Analytics).
2. Build > Authentication > Get started > bật **Email/Password**. Tab Users > Add user (email + mật khẩu của anh).
3. Build > Firestore Database > Create database > vị trí `asia-southeast1` > Production mode. Tab Rules: dán nội dung `firestore.rules` > Publish.
4. Project settings > Your apps > biểu tượng Web `</>` > đặt tên > chép khối `firebaseConfig` vào `config.js`.
5. Authentication > Settings > Authorized domains: thêm `chivinhnguyen58-gif.github.io`.

Cấu hình Firebase web không phải bí mật; dữ liệu được bảo vệ bằng đăng nhập + `firestore.rules`.
