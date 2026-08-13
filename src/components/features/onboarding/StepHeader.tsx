export function StepHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="px-6 pt-6">
      <p className="text-xs font-bold tracking-wide text-sky-500">
        {eyebrow}
      </p>
      <h1 className="mt-2 whitespace-pre-line text-3xl font-bold leading-tight text-slate-900">
        {title}
      </h1>
      {subtitle && <p className="mt-2 text-sm text-slate-500">{subtitle}</p>}
    </div>
  );
}
