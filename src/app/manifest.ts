import type { MetadataRoute } from "next";

// 진짜 홈 화면 위젯은 PWA로는 만들 수 없어서(iOS는 아예 미지원, Android도 네이티브 래퍼가 필요),
// 그 대신 아이콘을 길게 눌렀을 때 뜨는 "바로가기" 메뉴로 가장 비슷하게 흉내낸다 (작업명세서 #24).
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
      { src: "/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // 마스커블 아이콘 — 안드로이드는 기기마다 원형/둥근 네모 등 자기 방식대로 아이콘을 잘라내는데,
      // 로고가 잘릴 수 있어서 따로 여백을 더 두고 중앙에 작게 배치한 버전을 안전 영역용으로 둔다.
      { src: "/icon-192x192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512x512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "오늘 일정", url: "/home", icons: [{ src: "/icon-192x192.png", sizes: "192x192" }] },
      { name: "빠른 입력", url: "/ai", icons: [{ src: "/icon-192x192.png", sizes: "192x192" }] },
      { name: "집중 시작", url: "/focus", icons: [{ src: "/icon-192x192.png", sizes: "192x192" }] },
    ],
  };
}
