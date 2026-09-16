// 로고와 같은 하늘색(sky) 계열의 원형 로딩 스피너.
export function Spinner({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="불러오는 중"
      className={`${className} animate-spin rounded-full border-4 border-sky-100 dark:border-sky-500/20 border-t-sky-500`}
    />
  );
}
