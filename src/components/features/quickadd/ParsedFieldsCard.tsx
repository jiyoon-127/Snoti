import { SparkleIcon } from "@/components/ui/icons";
import type { ParsedRequest } from "@/components/features/quickadd/types";

export function ParsedFieldsCard({
  request,
}: {
  request: Pick<ParsedRequest, "subject" | "type" | "dueLabel" | "preference">;
}) {
  const rows: { label: string; value: string }[] = [
    { label: "과목", value: request.subject },
    { label: "종류", value: request.type },
    { label: "마감", value: request.dueLabel },
    { label: "선호", value: request.preference },
  ];

  return (
    <div className="rounded-2xl bg-sky-50 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600">
        <SparkleIcon className="h-4 w-4" />
        AI가 이렇게 이해했어요
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between">
            <span className="text-sm text-slate-500">{row.label}</span>
            <span className="text-sm font-bold text-slate-900">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
