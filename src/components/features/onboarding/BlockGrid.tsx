const CELL_COLOR: Record<string, string> = {
  muted: "bg-slate-100 dark:bg-slate-800",
  class: "bg-amber-200 dark:bg-amber-500/20",
  appointment: "bg-violet-200 dark:bg-violet-500/20",
  newAppointment: "bg-violet-400",
  study: "bg-sky-400",
  studyLight: "bg-sky-200 dark:bg-sky-500/20",
};

export type BlockCell = keyof typeof CELL_COLOR;

export function BlockGrid({
  rows,
  highlightCell,
  badgeCell,
}: {
  rows: BlockCell[][];
  highlightCell?: [row: number, col: number];
  badgeCell?: [row: number, col: number];
}) {
  return (
    <div className="relative flex flex-col gap-1.5 rounded-2xl bg-slate-50 dark:bg-slate-800 p-3">
      {badgeCell && (
        <span className="absolute -top-2 right-3 z-10 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
          충돌!
        </span>
      )}
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} className="flex gap-1.5">
          {row.map((cell, colIndex) => {
            const isHighlighted =
              highlightCell?.[0] === rowIndex && highlightCell?.[1] === colIndex;
            return (
              <span
                key={colIndex}
                className={`h-6 flex-1 rounded-md ${CELL_COLOR[cell]} ${
                  isHighlighted ? "ring-2 ring-rose-300 dark:ring-rose-500/50 ring-offset-1" : ""
                }`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function BlockLegend({
  items,
}: {
  items: { color: BlockCell; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((item) => (
        <span
          key={item.label}
          className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR[item.color]}`} />
          {item.label}
        </span>
      ))}
    </div>
  );
}
