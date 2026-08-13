import type { MetadataRoute } from "next";

// TODO: 실제 브랜드 컬러/아이콘 확정 후 값 교체, public/ 에 icon-192x192.png, icon-512x512.png 추가
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Snoti",
    short_name: "Snoti",
    description: "대학생을 위한 AI 학습 플래너",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#4FA8E0",
    icons: [
      { src: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
