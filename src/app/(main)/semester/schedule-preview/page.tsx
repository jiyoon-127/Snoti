"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import { AIWorkSummaryCard } from "@/components/features/schedule/AIWorkSummaryCard";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { loadProfile } from "@/lib/supabase/profile";
import { loadScheduleBlocks, saveScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import type { PlacementStats, PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { buildCurrentWeek, toMonthDay } from "@/lib/scheduling/format";
import { CheckIcon, ChevronLeftIcon } from "@/components/ui/icons";
import type { Database } from "@/lib/supabase/types";

type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

// `/semester/schedule-preview` — 자동 배치 결과 (ui_designs/06_auto_schedule.png)
// 예전엔 이 화면에 들어오기만 해도 /api/schedule/generate가 바로 실제 캘린더에 저장까지 끝내버려서,
// "이대로 시작하기"를 안 누르고 뒤로 나가거나 "직접 배치"를 골라도 이미 배치가 끝나 있었다 —
// 이제 이 화면은 dryRun으로 "계산만" 하고, "이대로 시작하기"를 눌러야(handleConfirm) 비로소
// 저장된다. 그 전까지는 뒤로 나가든 직접 배치를 고르든 아무것도 저장되지 않는다.
const CONFIRM_ROUTE = "/semester/schedule-preview/confirm";
const HOME_ROUTE = "/home";
const MANUAL_PLACEMENT_ROUTE = "/home/calendar";
const weekDays = buildCurrentWeek();

// placeStudyBlocks가 계산만 해둔(아직 저장 안 한) 세션들을, 이 주의 기존 일정이랑 같이 그리드에
// 섞어 보여주기 위해 UiScheduleBlock 모양으로 맞춘다 — 실제 DB id가 없으니 임시 id만 붙인다.
function toPreviewBlocks(placed: PlacedBlock[]): UiScheduleBlock[] {
  return placed.map((block) => ({
    id: `preview-${block.taskId}-${block.startsAt}`,
    startsAt: block.startsAt,
    endsAt: block.endsAt,
    tone: "study",
    title: block.title,
    courseId: block.courseId,
    assignmentId: block.taskId,
    isAiPlaced: true,
    status: "scheduled",
    reasons: block.reasons,
  }));
}

export default function SchedulePreviewPage() {
  const router = useRouter();
  const [existingBlocks, setExistingBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [placed, setPlaced] = useState<PlacedBlock[]>([]);
  const [stats, setStats] = useState<PlacementStats | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  // 수면 시간을 아직 안 넣은 사람에게만 "넣으면 그 시간을 피해서 배치해요" 안내를 띄운다(명세서 #26).
  // 강의계획서 업로드로 시작한 사람은 학기 직접 입력 화면을 안 거쳐서, 여기가 처음 묻기 좋은 자리다.
  const [isSleepUnset, setIsSleepUnset] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadProfile(createClient())
      .then((profile) => {
        if (!cancelled && profile) setIsSleepUnset(profile.sleep.bedtime === null || profile.sleep.wakeTime === null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        // 이 화면에 들어올 때마다 학기 수업표 대비 아직 안 배치된 과제가 있으면 어떻게 배치될지
        // "계산만" 해본다(dryRun) — 실제로 저장하는 건 "이대로 시작하기"를 눌렀을 때뿐이다.
        const generateResponse = await fetch("/api/schedule/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dryRun: true }),
        });
        if (!generateResponse.ok) {
          const body = await generateResponse.json().catch(() => null);
          throw new Error(body?.error ?? "자동 배치에 실패했어요.");
        }
        const generateBody = await generateResponse.json();
        if (!cancelled) {
          setStats(generateBody.stats ?? null);
          setPlaced(generateBody.placed ?? []);
        }

        const supabase = createClient();
        const from = weekDays[0].dateIso;
        const to = weekDays[weekDays.length - 1].dateIso;
        const result = await loadScheduleBlocks(supabase, { from, to });
        if (!cancelled) setExistingBlocks(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "일정을 불러오지 못했어요."
          );
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSelectBlock(block: UiScheduleBlock) {
    // 아직 저장 전인 미리보기 블록은 상세로 들어갈 "진짜" id가 없으니 탭을 막는다.
    if (block.id.startsWith("preview-")) return;
    router.push(`/semester/schedule-preview/${block.id}`);
  }

  // "이대로 시작하기" — 미리 계산해둔 세션들을 이제서야 실제로 저장한다.
  async function handleConfirm() {
    setIsConfirming(true);
    setLoadError(null);
    try {
      if (placed.length > 0) {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
        }
        const inserts: ScheduleBlockInsert[] = placed.map((block) => ({
          user_id: user.id,
          course_id: block.courseId,
          assignment_id: block.taskId,
          title: block.title,
          tone: "study",
          starts_at: block.startsAt,
          ends_at: block.endsAt,
          is_ai_placed: true,
          placement_reasons: block.reasons,
        }));
        await saveScheduleBlocks(supabase, inserts);
      }
      const query = stats ? `?stats=${encodeURIComponent(JSON.stringify(stats))}` : "";
      router.push(`${CONFIRM_ROUTE}${query}`);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "저장하지 못했어요.");
      setIsConfirming(false);
    }
  }

  const weekFrom = weekDays[0].dateIso;
  const weekTo = weekDays[weekDays.length - 1].dateIso;
  const previewBlocksThisWeek = toPreviewBlocks(placed).filter((block) => {
    const day = block.startsAt.slice(0, 10);
    return day >= weekFrom && day <= weekTo;
  });
  const blocks = existingBlocks === null ? null : [...existingBlocks, ...previewBlocksThisWeek];

  const studyCount = blocks?.filter((block) => block.tone === "study").length ?? 0;
  const first = toMonthDay(weekDays[0].dateIso);
  const last = toMonthDay(weekDays[weekDays.length - 1].dateIso);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="뒤로"
          className="mt-1 text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">자동 배치 결과</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {first.month}월 {first.day}일 — {last.day}일 · 학습 {studyCount}개
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {isSleepUnset && (
          <Link
            href="/settings#sleep"
            className="mb-4 block rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-sky-700 dark:text-sky-300"
          >
            지금은 08:00~23:00 사이에 배치했어요. 설정에서 수면 시간을 알려주시면 그 시간을 피해서 다시 배치해요 →
          </Link>
        )}
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {blocks === null ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">배치하는 중...</p>
        ) : (
          <>
            {stats && (
              <div className="mb-4">
                <AIWorkSummaryCard stats={stats} />
              </div>
            )}

            <WeekGrid weekDays={weekDays} blocks={blocks} onSelectBlock={handleSelectBlock} />

            <div className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckIcon className="h-4 w-4 shrink-0" />
              마감 임박순으로 빈 시간에 자동 배치했어요
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isConfirming || blocks === null}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isConfirming ? "저장 중..." : "이대로 시작하기"}
        </button>
        <button
          type="button"
          onClick={() => router.push(MANUAL_PLACEMENT_ROUTE)}
          disabled={isConfirming}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300 disabled:opacity-60"
        >
          직접 배치
        </button>
      </div>
    </div>
  );
}
