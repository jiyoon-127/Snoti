import type { SVGProps } from "react";

export function CalendarStarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3 10h18" />
      <path d="M12 13.3l1.05 2.1 2.3.35-1.65 1.65.4 2.3-2.1-1.1-2.1 1.1.4-2.3-1.65-1.65 2.3-.35z" />
    </svg>
  );
}
