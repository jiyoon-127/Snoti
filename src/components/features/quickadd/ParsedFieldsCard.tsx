import { SparkleIcon, PencilIcon } from "@/components/ui/icons";
import type { ParsedRequest } from "@/components/features/quickadd/types";

export function ParsedFieldsCard({
  request,
  onEdit,
}: {
  request: Pick<ParsedRequest, "title" | "subject" | "type" | "dueFieldLabel" | "dueLabel">;
  // 음성/사진 인식이 틀렸을 때(예: 과목명을 잘못 알아들음) 바로 고칠 수 있게 하는 버튼 — 없으면 숨긴다.
  onEdit?: () => void;
}) {
  // 제목 / 과목 / 종류 / 마감 — "선호"(한 번에 수행 등)는 잘 안 쓰이는 정보라 빼고, 무엇을 등록하는지 바로 보이게 제목을 넣었다.
  const rows: { label: string; value: string }[] = [
    { label: "제목", value: request.title },
    { label: "과목", value: request.subject },
    { label: "종류", value: request.type },
    { label: request.dueFieldLabel, value: request.dueLabel },
  ];

  return (
    <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
          <SparkleIcon className="h-4 w-4" />
          이렇게 정리했어요
        </p>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label="인식 결과 수정"
            className="flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400"
          >
            <PencilIcon className="h-3.5 w-3.5" />
            수정
          </button>
        )}
      </div>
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
