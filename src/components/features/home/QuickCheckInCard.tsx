"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SparkleIcon, MicIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { dismissClassCheckin } from "@/lib/supabase/classCheckinDismissals";

export function QuickCheckInCard({
  courseId,
  courseLabel,
  contextLabel,
  question,
  classEndsAt,
}: {
  courseId: string;
  courseLabel: string;
  contextLabel: string;
  question: string;
  // 이 카드가 어떤 수업 "회차"에 대한 건지 — 같은 회차는 "없었어요"를 누르면 다음에 홈에
  // 돌아와도 다시 안 뜨게, course_id랑 같이 기록해둔다.
  classEndsAt: string;
}) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  async function handleDismiss() {
    // 저장이 실패해도 이번 화면에서는 바로 닫아준다 — 최악의 경우 다음에 다시 뜨는 정도라
    // 사용자를 기다리게 할 정도는 아니다.
    setDismissed(true);
    try {
      const supabase = createClient();
      await dismissClassCheckin(supabase, { courseId, classEndsAt });
    } catch {
      // 조용히 무시
    }
  }

  return (
    <div className="rounded-xl border border-sky-100 dark:border-sky-500/20 bg-sky-50 dark:bg-sky-500/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
          <SparkleIcon className="h-4 w-4 shrink-0" />
          {courseLabel} · {contextLabel}
        </p>
        <span className="shrink-0 rounded-full bg-sky-100 dark:bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-600 dark:text-sky-400">
          확인 필요
        </span>
      </div>
      <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">{question}</p>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => router.push("/ai")}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
        >
          <MicIcon className="h-4 w-4" />
          음성
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="rounded-xl border border-sky-200 dark:border-sky-500/40 px-4 py-3 text-sm font-semibold text-sky-600 dark:text-sky-400"
        >
          없었어요
        </button>
      </div>
    </div>
  );
}
