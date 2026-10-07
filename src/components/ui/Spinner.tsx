import { CalendarIcon } from "@/components/ui/icons";

// 가운데 달력 로고(투명 배경, 하늘색)를 두고 그 주위로 하늘색 고리가 도는 로딩 스피너.
export function Spinner({ className = "h-16 w-16" }: { className?: string }) {
  return (
    <div role="status" aria-label="불러오는 중" className={`relative ${className}`}>
      {/* 바탕 링과 "도는 부분"을 같은 요소에 border-색 + border-t-색로 같이 주면, 다크모드
          변형 규칙이 나중에 선언돼서 border-t-색을 덮어써버려(다크모드에서만 안 도는 것처럼 보임) —
          그래서 두 요소로 분리해 border-t-색이 항상 이기도록 한다. */}
      <div className="absolute inset-0 rounded-full border-4 border-sky-100 dark:border-sky-500/20" />
      <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-sky-500" />
      <CalendarIcon className="absolute inset-0 m-auto h-1/2 w-1/2 text-sky-500" />
    </div>
  );
}
