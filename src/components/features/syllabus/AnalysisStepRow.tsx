import { CheckIcon } from "@/components/ui/icons";

export type AnalysisStepStatus = "pending" | "active" | "done";

function StepStatusIcon({ status }: { status: AnalysisStepStatus }) {
  if (status === "done") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
        <CheckIcon className="h-4 w-4" />
      </span>
    );
  }

  if (status === "active") {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-500">
        <span className="flex gap-0.5">
          <span className="h-1 w-1 animate-pulse rounded-full bg-current [animation-delay:0ms]" />
          <span className="h-1 w-1 animate-pulse rounded-full bg-current [animation-delay:150ms]" />
          <span className="h-1 w-1 animate-pulse rounded-full bg-current [animation-delay:300ms]" />
        </span>
      </span>
    );
  }

  return <span className="h-7 w-7 shrink-0 rounded-full border-2 border-slate-100" />;
}

export function AnalysisStepRow({
  label,
  status,
}: {
  label: string;
  status: AnalysisStepStatus;
}) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <div className="flex items-center gap-3">
        <StepStatusIcon status={status} />
        <span className="text-base text-slate-900">{label}</span>
      </div>
      {status === "done" && (
        <span className="text-sm font-semibold text-emerald-500">완료</span>
      )}
      {status === "active" && (
        <span className="text-sm font-semibold text-sky-500">진행 중</span>
      )}
    </div>
  );
}
