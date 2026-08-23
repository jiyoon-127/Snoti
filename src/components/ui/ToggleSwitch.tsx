export function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={
        checked
          ? "h-6 w-11 shrink-0 rounded-full bg-sky-500 p-0.5 transition-colors"
          : "h-6 w-11 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700 p-0.5 transition-colors"
      }
    >
      <span
        className={
          checked
            ? "block h-5 w-5 translate-x-5 rounded-full bg-white dark:bg-slate-900 transition-transform"
            : "block h-5 w-5 translate-x-0 rounded-full bg-white dark:bg-slate-900 transition-transform"
        }
      />
    </button>
  );
}
