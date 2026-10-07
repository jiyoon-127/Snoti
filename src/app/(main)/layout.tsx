import { BottomNav } from "@/components/layout/BottomNav";
import { GlobalFab } from "@/components/layout/GlobalFab";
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
        <BottomNav />
      </div>
    </SyllabusUploadProvider>
  );
}
