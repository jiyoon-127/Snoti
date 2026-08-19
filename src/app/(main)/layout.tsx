import { BottomNav } from "@/components/layout/BottomNav";
import { SyllabusUploadProvider } from "@/components/features/syllabus/SyllabusUploadContext";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SyllabusUploadProvider>
      <div className="flex flex-1 flex-col">
        <div className="flex-1 overflow-y-auto">{children}</div>
        <BottomNav />
      </div>
    </SyllabusUploadProvider>
  );
}
