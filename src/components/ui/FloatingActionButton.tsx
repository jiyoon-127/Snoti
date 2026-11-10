import type { ReactNode } from "react";

export function FloatingActionButton({
  onClick,
  children,
  label,
  tutorialTarget,
}: {
  onClick: () => void;
  children: ReactNode;
  label: string;
  tutorialTarget?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      data-tutorial={tutorialTarget}
      className="fixed bottom-24 right-6 flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white shadow-lg shadow-sky-500/30"
    >
      {children}
    </button>
  );
}
