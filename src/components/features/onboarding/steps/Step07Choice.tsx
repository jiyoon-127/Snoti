import { OptionCard } from "@/components/features/onboarding/OptionCard";
import { CheckIcon, RefreshIcon, PencilIcon } from "@/components/ui/icons";

export function Step07Choice() {
  return (
    <div className="flex flex-col gap-3">
      <OptionCard
        selected
        icon={<CheckIcon className="h-5 w-5" />}
        title="이대로 확정"
        subtitle="AI 제안 그대로 진행"
      />
      <OptionCard
        icon={<RefreshIcon className="h-5 w-5" />}
        title="다시 배치"
        subtitle="다른 안으로 제안받기"
      />
      <OptionCard
        icon={<PencilIcon className="h-5 w-5" />}
        title="직접 수정"
        subtitle="시간을 내가 정하기"
      />
    </div>
  );
}
