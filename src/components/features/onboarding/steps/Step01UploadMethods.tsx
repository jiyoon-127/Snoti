import { OptionCard } from "@/components/features/onboarding/OptionCard";
import { DocumentIcon, CameraIcon, CaptureIcon } from "@/components/ui/icons";

export function Step01UploadMethods() {
  return (
    <div className="flex flex-col gap-3">
      <OptionCard
        icon={<DocumentIcon className="h-5 w-5" />}
        title="PDF 파일"
        subtitle="이미 가진 강의계획서"
      />
      <OptionCard
        icon={<CameraIcon className="h-5 w-5" />}
        title="사진 촬영"
        subtitle="종이로 받은 강의계획서"
      />
      <OptionCard
        icon={<CaptureIcon className="h-5 w-5" />}
        title="화면 캡처"
        subtitle="학교 웹사이트 캡처"
      />
      <p className="pt-2 text-center text-sm text-slate-400 dark:text-slate-500">
        여러 형식 동시 업로드 OK
      </p>
    </div>
  );
}
