"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";

// `/` — 스플래시 화면 (ui_designs/33_splash.png)
// 잠시 후 온보딩 워크스루로 자동 전환된다.
const SPLASH_REDIRECT_DELAY_MS = 1800;

export default function SplashPage() {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => {
      router.replace("/walkthrough");
    }, SPLASH_REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center px-8 text-center"
      style={{
        background:
          "radial-gradient(ellipse 70% 55% at 50% 32%, #dbeefe 0%, #ffffff 65%)",
      }}
    >
      <AppMark />

      <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900">
        Snoti
      </h1>

      <p className="mt-3 text-base leading-7 text-slate-500">
        대학생을 위한
        <br />
        AI 학습 플래너
      </p>

      <div className="mt-8 flex items-center gap-1.5" aria-hidden="true">
        <span className="h-1.5 w-4 rounded-full bg-sky-500" />
        <span className="h-1.5 w-1.5 rounded-full bg-sky-200" />
        <span className="h-1.5 w-1.5 rounded-full bg-sky-200" />
      </div>
    </div>
  );
}
