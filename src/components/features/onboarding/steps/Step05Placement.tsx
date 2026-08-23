import { FlowArrow } from "@/components/features/onboarding/FlowArrow";
import { BlockGrid, BlockLegend } from "@/components/features/onboarding/BlockGrid";

export function Step05Placement() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          먼저 — 고정된 일정
        </p>
        <BlockGrid
          rows={[
            ["muted", "class", "muted", "muted", "class"],
            ["muted", "class", "appointment", "muted", "muted"],
          ]}
        />
        <BlockLegend
          items={[
            { color: "class", label: "수업" },
            { color: "appointment", label: "약속" },
          ]}
        />
      </div>

      <FlowArrow sparkles="single" />

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          그 다음 — 빈 시간에 학습 블록
        </p>
        <BlockGrid
          rows={[
            ["study", "class", "study", "study", "class"],
            ["study", "study", "appointment", "study", "study"],
          ]}
        />
        <BlockLegend items={[{ color: "study", label: "AI 학습 블록" }]} />
      </div>
    </div>
  );
}
