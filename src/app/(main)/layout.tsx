import { BottomNav } from "@/components/layout/BottomNav";
import { GlobalFab } from "@/components/layout/GlobalFab";
import { VisitTracker } from "@/components/layout/VisitTracker";
import { ErrorReporter } from "@/components/layout/ErrorReporter";
import { AnalyticsTracker } from "@/components/layout/AnalyticsTracker";
import { AppTutorial } from "@/components/features/tutorial/AppTutorial";
import { SyllabusUploadProvider } from "@/components/features/syllabus/SyllabusUploadContext";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SyllabusUploadProvider>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
        <GlobalFab />
        <VisitTracker />
        <ErrorReporter />
        <AnalyticsTracker />
        <BottomNav />
        <AppTutorial />
      </div>
    </SyllabusUploadProvider>
  );
}
