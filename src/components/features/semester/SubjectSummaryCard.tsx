export function SubjectSummaryCard({
  name,
  summary,
  colorClass,
}: {
  name: string;
  summary: string;
  colorClass: string;
}) {
  return (
    <div className={`rounded-2xl p-4 ${colorClass}`}>
      <p className="text-base font-bold text-slate-900">{name}</p>
      <p className="mt-0.5 text-sm text-slate-600">{summary}</p>
    </div>
  );
}
