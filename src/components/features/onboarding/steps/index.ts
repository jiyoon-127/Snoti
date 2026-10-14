import type { ComponentType } from "react";
import { Step02AiOrganize } from "@/components/features/onboarding/steps/Step02AiOrganize";
import { Step05Placement } from "@/components/features/onboarding/steps/Step05Placement";
import { Step06Explanation } from "@/components/features/onboarding/steps/Step06Explanation";
import { Step08Rebuild } from "@/components/features/onboarding/steps/Step08Rebuild";

export type WalkthroughStep = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  Content: ComponentType;
};

// 원래 8단계(업로드/AI분석/검토/계산/배치/설명/선택/재구성)였는데, 앞에 있던 3장짜리 스플래시
// 인트로와 내용이 겹친다는 피드백으로 둘을 하나로 합치면서 비슷한 단계끼리도 묶어 4단계로
// 줄였다 — "입력"과 "재조정"이 핵심이라는 팀 피드백에 맞춰, 그 두 가지가 가장 잘 보이게 남기고
// 나머지는 각 단계의 부제목 문구로만 짧게 언급한다.
export const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    eyebrow: "STEP 01 · 입력",
    title: "강의계획서 한 장이면\nAI가 정리해드려요",
    subtitle: "PDF·사진·캡처 모두 가능, 최종 확인은 당신이 해요",
    Content: Step02AiOrganize,
  },
  {
    eyebrow: "STEP 02 · 자동 배치",
    title: "공부량을 계산해서\n빈 시간에 채워요",
    subtitle: "시험일·평가 비율을 보고, 수업·약속은 그대로 둬요",
    Content: Step05Placement,
  },
  {
    eyebrow: "STEP 03 · 설명과 선택",
    title: "왜 이 시간인지 알려주고\n결정은 항상 당신 몫",
    subtitle: "마음에 안 들면 다시 배치하거나 직접 수정해요",
    Content: Step06Explanation,
  },
  {
    eyebrow: "STEP 04 · 일정 재구성",
    title: "계획이 틀어져도\n다시 이어가요",
    subtitle: "Snoti의 가장 중요한 부분",
    Content: Step08Rebuild,
  },
];
