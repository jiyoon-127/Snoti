"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StepHeader } from "@/components/features/onboarding/StepHeader";
import { StepDots } from "@/components/features/onboarding/StepDots";
import { WALKTHROUGH_STEPS } from "@/components/features/onboarding/steps";

// `/walkthrough` — 기능 소개 워크스루 (ui_designs/23_upload_methods.png ~ 30_rebuild.png)
// 튜토리얼을 보고 있다는 건 아직 계정이 없는 첫 방문자라는 뜻이라, 로그인이 아니라
// 회원가입 탭이 기본으로 선택된 상태로 /login에 보낸다.
const NEXT_ROUTE_AFTER_WALKTHROUGH = "/login?mode=signup";

export default function WalkthroughPage() {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);

  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === WALKTHROUGH_STEPS.length - 1;
  const step = WALKTHROUGH_STEPS[stepIndex];
  const StepContent = step.Content;

  function goToNext() {
    if (isLastStep) {
      router.push(NEXT_ROUTE_AFTER_WALKTHROUGH);
      return;
    }
    setStepIndex((index) => index + 1);
  }

  function goToPrevious() {
    setStepIndex((index) => Math.max(0, index - 1));
  }

  return (
    <div className="flex flex-1 flex-col">
      <StepHeader
        eyebrow={step.eyebrow}
        title={step.title}
        subtitle={step.subtitle}
      />

      <div className="flex-1 overflow-y-auto px-4 py-8">
        <StepContent />
      </div>

      <div className="flex flex-col gap-4 px-4 pb-8 pt-4">
        <StepDots
          total={WALKTHROUGH_STEPS.length}
          activeIndex={stepIndex}
          onSelect={setStepIndex}
        />

        <div className="flex items-center gap-3">
          {!isFirstStep && (
            <button
              type="button"
              onClick={goToPrevious}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-4 text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              이전
            </button>
          )}
          <button
            type="button"
            onClick={goToNext}
            className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
          >
            {isLastStep ? "시작하기" : "다음"}
          </button>
        </div>

        {!isLastStep && (
          <button
            type="button"
            onClick={() => router.push(NEXT_ROUTE_AFTER_WALKTHROUGH)}
            className="text-center text-sm text-slate-400 dark:text-slate-500"
          >
            건너뛰기
          </button>
        )}
      </div>
    </div>
  );
}
