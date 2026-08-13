import type { ComponentType } from "react";
import { Step01UploadMethods } from "@/components/features/onboarding/steps/Step01UploadMethods";
import { Step02AiOrganize } from "@/components/features/onboarding/steps/Step02AiOrganize";
import { Step03Review } from "@/components/features/onboarding/steps/Step03Review";
import { Step04Calculate } from "@/components/features/onboarding/steps/Step04Calculate";
import { Step05Placement } from "@/components/features/onboarding/steps/Step05Placement";
import { Step06Explanation } from "@/components/features/onboarding/steps/Step06Explanation";
import { Step07Choice } from "@/components/features/onboarding/steps/Step07Choice";
import { Step08Rebuild } from "@/components/features/onboarding/steps/Step08Rebuild";

export type WalkthroughStep = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  Content: ComponentType;
};

// ui_designs/23_upload_methods.png ~ 30_rebuild.png
export const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    eyebrow: "STEP 01 · 학기 시작",
    title: "한 학기를\n한 번에 올리세요",
    subtitle: "형식이 달라도 괜찮아요",
    Content: Step01UploadMethods,
  },
  {
    eyebrow: "STEP 02 · AI 분석",
    title: "AI가 항목별로\n정리해줘요",
    subtitle: "흩어진 정보가 한눈에",
    Content: Step02AiOrganize,
  },
  {
    eyebrow: "STEP 03 · 검토",
    title: "최종 결정은\n당신이 해요",
    subtitle: "AI가 정리한 결과를 확인하고 고칠 수 있어요",
    Content: Step03Review,
  },
  {
    eyebrow: "STEP 04 · 계산",
    title: "필요한 공부량을\n계산해줘요",
    subtitle: "캘린더와 다른 결정적 차이",
    Content: Step04Calculate,
  },
  {
    eyebrow: "STEP 05 · 배치",
    title: "빈 시간에\n자동으로 채워요",
    subtitle: "수업과 약속은 그대로, 사이사이만",
    Content: Step05Placement,
  },
  {
    eyebrow: "STEP 06 · 설명 가능 AI",
    title: "왜 이 시간에 배치했는지\n알려줘요",
    Content: Step06Explanation,
  },
  {
    eyebrow: "STEP 07 · 사용자 선택",
    title: "AI는 제안만,\n결정은 당신이",
    subtitle: "마음에 안 들면 언제든 바꿔요",
    Content: Step07Choice,
  },
  {
    eyebrow: "STEP 08 · 일정 재구성",
    title: "계획이 틀어져도\n다시 이어가요",
    subtitle: "Snoti의 가장 중요한 부분",
    Content: Step08Rebuild,
  },
];
