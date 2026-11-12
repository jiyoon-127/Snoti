import { CalendarUndoProvider } from "@/components/features/schedule/CalendarUndoProvider";

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return <CalendarUndoProvider>{children}</CalendarUndoProvider>;
}
