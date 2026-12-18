/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Chỉ có tác dụng với `npm run dev`: cho phép mở site dev từ thiết bị khác trong mạng LAN
  // (ví dụ điện thoại truy cập http://10.190.40.87:3000 để thử nhấn giữ trên timeline).
  allowedDevOrigins: ["10.190.40.87"],
};

export default nextConfig;
