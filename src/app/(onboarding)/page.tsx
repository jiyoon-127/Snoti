"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { IntroSlide1 } from "@/components/features/onboarding/IntroSlide1";
import { IntroSlide2 } from "@/components/features/onboarding/IntroSlide2";
import { IntroSlide3 } from "@/components/features/onboarding/IntroSlide3";
import { StepDots } from "@/components/features/onboarding/StepDots";

// `/` — 스플래시 → 소개 → 마무리 3장 인트로 (ui_designs/33_splash.png, 34_infographic.png, 35_ending.png)
// 화면을 탭하면 바로 다음 장으로, 가만히 두면 자동으로 넘어간다. 마지막 장 다음은 온보딩 워크스루로 이동.
const SLIDES = [IntroSlide1, IntroSlide2, IntroSlide3];
const SLIDE_DURATIONS_MS = [1800, 4500, 1800];
const NEXT_ROUTE = "/walkthrough";

export default function IntroPage() {
  const router = useRouter();
  const [slideIndex, setSlideIndex] = useState(0);

  function goToNext() {
    // 라우터 이동(router.replace)은 setState 업데이터 함수 안에서 호출하면 안 된다 —
    // React가 이걸 "다른 컴포넌트(Router)를 렌더링 도중에 업데이트했다"고 보고 에러를 낸다.
    // 그래서 이동 여부 판단과 실제 setSlideIndex 호출을 분리한다.
    if (slideIndex >= SLIDES.length - 1) {
      router.replace(NEXT_ROUTE);
      return;
    }
    setSlideIndex((current) => current + 1);
  }

  useEffect(() => {
    const timer = setTimeout(goToNext, SLIDE_DURATIONS_MS[slideIndex]);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideIndex]);

  const CurrentSlide = SLIDES[slideIndex];
  const isLastSlide = slideIndex === SLIDES.length - 1;

  return (
    <div className="relative flex flex-1 flex-col" onClick={goToNext}>
      <CurrentSlide />
      <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center">
        <div
          className="pointer-events-auto"
          onClick={(event) => event.stopPropagation()}
        >
          <StepDots
            total={SLIDES.length}
            activeIndex={slideIndex}
            onSelect={setSlideIndex}
            variant={isLastSlide ? "light" : "default"}
          />
        </div>
      </div>
    </div>
  );
}
