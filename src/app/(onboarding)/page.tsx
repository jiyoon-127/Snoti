"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { IntroSlide1 } from "@/components/features/onboarding/IntroSlide1";

// `/` — 짧은 브랜드 스플래시 한 장(ui_designs/33_splash.png)만 보여주고 바로 온보딩
// 워크스루로 넘어간다. 예전엔 소개 인포그래픽·마무리 문구까지 3장을 더 보여줬는데, 내용이
// 뒤이은 워크스루(기능 설명)와 많이 겹쳐서 "소개 화면이 두 번 나온다"는 피드백으로 하나로
// 합쳤다 — 자세한 설명은 전부 워크스루 쪽에서 한다.
const SPLASH_DURATION_MS = 1200;
const NEXT_ROUTE = "/walkthrough";

export default function IntroPage() {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => router.replace(NEXT_ROUTE), SPLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <div className="flex flex-1 flex-col" onClick={() => router.replace(NEXT_ROUTE)}>
      <IntroSlide1 />
    </div>
  );
}
