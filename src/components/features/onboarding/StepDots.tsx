export function StepDots({
  total,
  activeIndex,
  onSelect,
}: {
  total: number;
  activeIndex: number;
  onSelect?: (index: number) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
      {Array.from({ length: total }).map((_, index) => {
        const isActive = index === activeIndex;
        return (
          <button
            key={index}
            type="button"
            onClick={() => onSelect?.(index)}
            className={
              isActive
                ? "h-1.5 w-4 rounded-full bg-sky-500"
                : "h-1.5 w-1.5 rounded-full bg-sky-200"
            }
          />
        );
      })}
    </div>
  );
}
