import { FlowArrow } from "@/components/features/onboarding/FlowArrow";
import { BlockGrid, BlockLegend } from "@/components/features/onboarding/BlockGrid";

export function Step08Rebuild() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">기존 계획</p>
        <BlockGrid
          rows={[
            ["study", "studyLight", "study", "muted", "study"],
            ["muted", "studyLight", "muted", "study", "muted"],
          ]}
          highlightCell={[1, 1]}
          badgeCell={[0, 4]}
        />
      </div>

      <FlowArrow sparkles="single" label="AI 자동 재배치" />

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">재배치 후</p>
        <BlockGrid
          rows={[
            ["study", "newAppointment", "study", "studyLight", "study"],
            ["muted", "newAppointment", "studyLight", "study", "muted"],
          ]}
        />
        <BlockLegend
          items={[
            { color: "newAppointment", label: "새 약속" },
            { color: "studyLight", label: "이동된 학습" },
          ]}
        />
      </div>
    </div>
  );
}
