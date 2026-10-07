import {
  UploadIcon,
  CalculatorIcon,
  CalendarClockIcon,
  PlayIcon,
  BarChartIcon,
  RefreshIcon,
} from "@/components/ui/icons";
import type { ComponentType, SVGProps } from "react";

type Tone = "sky" | "emerald" | "amber";

const TONE_STYLES: Record<Tone, { bg: string; text: string }> = {
  sky: { bg: "bg-sky-50 dark:bg-sky-500/10", text: "text-sky-500 dark:text-sky-400" },
  emerald: { bg: "bg-emerald-50 dark:bg-emerald-500/10", text: "text-emerald-500 dark:text-emerald-400" },
  amber: { bg: "bg-amber-50 dark:bg-amber-500/10", text: "text-amber-500" },
};

const STEPS: {
  number: string;
  title: string;
  subtitle: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: Tone;
}[] = [
  { number: "01", title: "강의계획서 정리", subtitle: "PDF · 사진 · 캡처 자동 분석", icon: UploadIcon, tone: "sky" },
  { number: "02", title: "공부량 계산", subtitle: "평가 비율 × 시험까지 기간", icon: CalculatorIcon, tone: "sky" },
  { number: "03", title: "빈 시간 배치", subtitle: "수업·약속 사이 자동 배치", icon: CalendarClockIcon, tone: "sky" },
  { number: "04", title: "집중 실행", subtitle: "타이머 · 방해금지 · 기록", icon: PlayIcon, tone: "emerald" },
  { number: "05", title: "피드백 반영", subtitle: "실제 시간 → 다음 배치 보정", icon: BarChartIcon, tone: "amber" },
  { number: "06", title: "일정 재구성", subtitle: "계획이 틀어져도 다시 이어가요", icon: RefreshIcon, tone: "sky" },
];

// ui_designs/34_infographic.png
export function IntroSlide2() {
  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-4 pt-6">
      <p className="text-sm font-semibold text-sky-500 dark:text-sky-400">Snoti의 작동 방식</p>
      <h1 className="mt-1 text-3xl font-bold leading-tight text-slate-900 dark:text-slate-50">
        한 학기를 다시 잇는
        <br />
        6단계
      </h1>

      <div className="mt-6 flex flex-col">
        {STEPS.map((step, index) => {
          const style = TONE_STYLES[step.tone];
          const Icon = step.icon;
          return (
            <div key={step.number} className="flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.bg} ${style.text}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                {index < STEPS.length - 1 && (
                  <span className="w-px flex-1 bg-slate-100 dark:bg-slate-800" />
                )}
              </div>
              <div className={index < STEPS.length - 1 ? "pb-6" : "pb-2"}>
                <p className={`text-xs font-bold ${style.text}`}>
                  {step.number}
                </p>
                <p className="text-base font-bold text-slate-900 dark:text-slate-50">{step.title}</p>
                <p className="text-sm text-slate-400 dark:text-slate-500">{step.subtitle}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mb-6 mt-2 rounded-full bg-sky-50 dark:bg-sky-500/10 px-5 py-4 text-center text-sm text-slate-700 dark:text-slate-200">
        계획을 만드는 것보다 <span className="font-bold">이어가는 것</span>이
        중요해요
      </div>
    </div>
  );
}
