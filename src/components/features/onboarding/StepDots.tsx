export function StepDots({
  total,
  activeIndex,
  onSelect,
  variant = "default",
}: {
  total: number;
  activeIndex: number;
  onSelect?: (index: number) => void;
  variant?: "default" | "light";
}) {
  return (
    <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
      {Array.from({ length: total }).map((_, index) => {
        const isActive = index === activeIndex;
        const activeClass =
          variant === "light" ? "bg-white dark:bg-slate-900" : "bg-sky-500";
        const inactiveClass =
          variant === "light" ? "bg-white dark:bg-slate-900/40" : "bg-sky-200 dark:bg-sky-500/20";
        return (
          <button
            key={index}
            type="button"
            onClick={() => onSelect?.(index)}
            className={
              isActive
                ? `h-1.5 w-4 rounded-full ${activeClass}`
                : `h-1.5 w-1.5 rounded-full ${inactiveClass}`
            }
          />
        );
      })}
    </div>
  );
}
