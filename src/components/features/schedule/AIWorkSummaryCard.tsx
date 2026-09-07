import { SparkleIcon } from "@/components/ui/icons";
import type { PlacementStats } from "@/lib/scheduling/placeStudyBlocks";

// 배치 결과 화면에서 "무슨 계산을 했는지"를 숫자로 보여주는 카드.
// "AI가 배치했어요"처럼 뭉뚱그리지 않고, 실제로 몇 개를 비교했는지 드러낸다.
export function AIWorkSummaryCard({ stats }: { stats: PlacementStats }) {
  return (
    <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
        <SparkleIcon className="h-4 w-4" />
        자동 배치가 한 일
      </p>
      <p className="mt-1.5 text-sm leading-6 text-slate-700 dark:text-slate-200">
        과제 <span className="font-bold">{stats.consideredTasks}개</span>의 마감일·평가비율을
        대조하고, 빈 시간 후보 <span className="font-bold">{stats.candidateSlots}개</span> 중{" "}
        <span className="font-bold">{stats.conflictsAvoided}개</span>의 충돌을 피해서 배치했어요.
      </p>
    </div>
  );
}
