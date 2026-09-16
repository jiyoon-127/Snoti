import { CalendarIcon } from "@/components/ui/icons";

// 가운데 달력 로고(투명 배경, 하늘색)를 두고 그 주위로 하늘색 고리가 도는 로딩 스피너.
export function Spinner({ className = "h-16 w-16" }: { className?: string }) {
  return (
    <div role="status" aria-label="불러오는 중" className={`relative ${className}`}>
      <div className="absolute inset-0 animate-spin rounded-full border-4 border-sky-100 dark:border-sky-500/20 border-t-sky-500" />
      <CalendarIcon className="absolute inset-0 m-auto h-1/2 w-1/2 text-sky-500" />
    </div>
  );
}
