export type QuickAddMethod = "voice" | "photo" | "manual";

const METHODS: { key: QuickAddMethod; label: string }[] = [
  { key: "voice", label: "음성" },
  { key: "photo", label: "사진" },
  { key: "manual", label: "직접" },
];

export function MethodTabs({
  value,
  onChange,
}: {
  value: QuickAddMethod;
  onChange: (method: QuickAddMethod) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      {METHODS.map((method) => {
        const selected = method.key === value;
        return (
          <button
            key={method.key}
            type="button"
            onClick={() => onChange(method.key)}
            className={
              selected
                ? "flex flex-1 items-center justify-center gap-1.5 rounded-full bg-sky-100 dark:bg-sky-500/15 py-3 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-full border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            {selected && <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />}
            {method.label}
          </button>
        );
      })}
    </div>
  );
}
