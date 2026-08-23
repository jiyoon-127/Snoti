import { ArrowDownIcon, SparkleIcon } from "@/components/ui/icons";

export function FlowArrow({
  sparkles = "single",
  label,
}: {
  sparkles?: "single" | "double";
  label?: string;
}) {
  return (
    <div className="flex items-center justify-center gap-2 py-2 text-sky-400">
      <SparkleIcon className="h-3.5 w-3.5" />
      <ArrowDownIcon className="h-5 w-5" />
      {sparkles === "double" && <SparkleIcon className="h-3.5 w-3.5" />}
      {label && (
        <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      )}
    </div>
  );
}
