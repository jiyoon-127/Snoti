import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Snoti",
  description: "대학생을 위한 AI 학습 플래너",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* 하이드레이션 전에 동기적으로 실행돼야 "밝은 화면이 잠깐 보였다가 어두워지는" 깜빡임이 없다 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="h-full flex flex-col" suppressHydrationWarning>
        {/* iOS Safari는 터치(손가락)로 눌렀을 때 CSS :active가 안 먹는 오래된 특이한 동작 방식이
            있는데, document에 touchstart 리스너가 하나라도 있으면 그때부턴 제대로 작동한다 —
            아무 동작도 안 하는 리스너라 기능상 영향은 없고, 이 트릭만으로 :active가 켜진다. */}
        <script dangerouslySetInnerHTML={{ __html: "document.addEventListener('touchstart', function(){}, {passive:true});" }} />
        {children}
      </body>
    </html>
  );
}
