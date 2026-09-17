import { SparkleIcon } from "@/components/ui/icons";
import type { ParsedRequest } from "@/components/features/quickadd/types";

export function ParsedFieldsCard({
  request,
}: {
  request: Pick<ParsedRequest, "subject" | "type" | "dueFieldLabel" | "dueLabel" | "preference">;
}) {
  const rows: { label: string; value: string }[] = [
    { label: "과목", value: request.subject },
    { label: "종류", value: request.type },
    { label: request.dueFieldLabel, value: request.dueLabel },
    { label: "선호", value: request.preference },
  ];

  return (
    <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
        <SparkleIcon className="h-4 w-4" />
        이렇게 정리했어요
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between">
            <span className="text-sm text-slate-500 dark:text-slate-400">{row.label}</span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-50">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
