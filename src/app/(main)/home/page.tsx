"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";
import { QuickCheckInCard } from "@/components/features/home/QuickCheckInCard";
import { FatigueCheckinCard } from "@/components/features/home/FatigueCheckinCard";
import { TodaySchedule } from "@/components/features/home/TodaySchedule";
import { UpcomingAssignments } from "@/components/features/home/UpcomingAssignments";
import { UpcomingExamCard } from "@/components/features/home/UpcomingExamCard";
import { HomeCarousel } from "@/components/features/home/HomeCarousel";
import { SettingsIcon, BellIcon, FlameIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { loadStreakInfo, type StreakInfo } from "@/lib/supabase/streak";
import { loadProfile } from "@/lib/supabase/profile";
import { loadTodayCheckin, saveTodayCheckin } from "@/lib/supabase/checkins";
import { loadUnreadCount } from "@/lib/supabase/notifications";
import { loadUpcomingAssignments, type UpcomingAssignment } from "@/lib/supabase/upcomingAssignments";
import { loadUpcomingExam, type UpcomingExam } from "@/lib/supabase/upcomingExam";
import { loadTodayAssignmentDeadlines, type TodayAssignmentDeadline } from "@/lib/supabase/todayDeadlines";
import {
  loadClassCheckinSuppression,
  checkinDismissalKey,
  type ClassCheckinSuppression,
} from "@/lib/supabase/classCheckinDismissals";
import { todayDateOnly } from "@/lib/scheduling/format";

// `/home` — 홈 대시보드 (ui_designs/09_home.png)
const DEFAULT_USER_NAME = "하루";
const SETTINGS_ROUTE = "/settings";
const NOTIFICATIONS_ROUTE = "/notifications";
const STREAK_ROUTE = "/home/streak";
// 수업이 끝난 지 이 시간 안이어야 "방금 끝난 수업"으로 보고 체크인 카드를 보여준다.
const RECENT_CLASS_WINDOW_MS = 3 * 60 * 60 * 1000;

// 오늘 일정 중 "방금 끝난 수업"을 찾는다 — 여러 개면 가장 최근에 끝난 것 하나만 보여준다.
// 이미 "없었어요"를 누른 회차이거나, 과목 자체가 음소거(muted) 상태면 후보에서 뺀다.
function findRecentlyEndedClass(
  items: UiScheduleBlock[],
  suppression: ClassCheckinSuppression
): UiScheduleBlock | null {
  const now = Date.now();
  let latest: UiScheduleBlock | null = null;
  let latestEndsAt = -Infinity;

  for (const item of items) {
    if (item.tone !== "class" || !item.courseId) continue;
    if (suppression.mutedCourseIds.has(item.courseId)) continue;
    if (suppression.dismissedPairs.has(checkinDismissalKey(item.courseId, item.endsAt))) continue;
    const endsAt = new Date(item.endsAt).getTime();
    if (endsAt > now || now - endsAt > RECENT_CLASS_WINDOW_MS) continue;
    if (endsAt > latestEndsAt) {
      latest = item;
      latestEndsAt = endsAt;
    }
  }

  return latest;
}

export default function HomePage() {
  const router = useRouter();
  const [userName, setUserName] = useState<string | null>(null);
  const [todayItems, setTodayItems] = useState<UiScheduleBlock[] | null>(null);
  const [checkinSuppression, setCheckinSuppression] = useState<ClassCheckinSuppression>({
    dismissedPairs: new Set(),
    mutedCourseIds: new Set(),
  });
  const [todayDeadlines, setTodayDeadlines] = useState<TodayAssignmentDeadline[] | null>(null);
  const [upcomingAssignments, setUpcomingAssignments] = useState<UpcomingAssignment[] | null>(null);
  const [upcomingExams, setUpcomingExams] = useState<UpcomingExam[] | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [todayFatigueScore, setTodayFatigueScore] = useState<number | null>(null);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const today = todayDateOnly();
        const [
          scheduleResult,
          todayDeadlinesResult,
          upcomingResult,
          upcomingExamsResult,
          streakResult,
          profile,
          todayCheckin,
          unreadCount,
        ] = await Promise.all([
          loadScheduleBlocks(supabase, { from: today, to: today }),
          loadTodayAssignmentDeadlines(supabase),
          loadUpcomingAssignments(supabase),
          loadUpcomingExam(supabase),
          loadStreakInfo(supabase),
          loadProfile(supabase),
          loadTodayCheckin(supabase),
          loadUnreadCount(supabase),
        ]);
        // 오늘 끝난 수업이 있는 과목들만 추려서, 그 과목들에 대한 체크인 "음소거" 여부를 따로
        // 불러온다 — 전체 과목이 아니라 오늘 관련 있는 과목만 조회하면 되니 이렇게 나눴다.
        const classCourseIds = [
          ...new Set(
            scheduleResult
              .filter((item): item is UiScheduleBlock & { courseId: string } => item.tone === "class" && Boolean(item.courseId))
              .map((item) => item.courseId)
          ),
        ];
        const suppressionResult = await loadClassCheckinSuppression(supabase, classCourseIds);

        if (!cancelled) {
          setTodayItems(scheduleResult);
          setCheckinSuppression(suppressionResult);
          setTodayDeadlines(todayDeadlinesResult);
          setUpcomingAssignments(upcomingResult);
          setUpcomingExams(upcomingExamsResult);
          setStreak(streakResult);
          setUserName(profile?.displayName ?? DEFAULT_USER_NAME);
          setTodayFatigueScore(todayCheckin?.fatigueScore ?? null);
          setHasUnreadNotifications(unreadCount > 0);
        }
      } catch (error) {
        if (!cancelled) {
          setUserName((current) => current ?? DEFAULT_USER_NAME);
          setLoadError(
            error instanceof Error ? error.message : "오늘 일정을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // 이름·오늘 일정·스트릭이 다 준비되기 전에는 화면 일부만 먼저 그려서 내용이
  // 하나씩 바뀌는 걸 보여주지 않고, 전부 준비된 뒤 한 번에 화면을 그린다.
  if (userName === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const recentlyEndedClass = todayItems ? findRecentlyEndedClass(todayItems, checkinSuppression) : null;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pt-6">
        <div className="flex items-center gap-2">
          <Logo className="h-10 w-auto" />
          {streak && (
            <button
              type="button"
              onClick={() => router.push(STREAK_ROUTE)}
              aria-label={`연속 학습 ${streak.currentStreakDays}일 — 스트릭 보기`}
              className="flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-sm font-bold text-emerald-600 dark:text-emerald-400"
            >
              <FlameIcon className="h-4 w-4" />
              {streak.currentStreakDays}
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-50">{userName}님</h1>
          <button
            type="button"
            onClick={() => router.push(NOTIFICATIONS_ROUTE)}
            aria-label="알림"
            className="relative text-slate-400 dark:text-slate-500"
          >
            <BellIcon className="h-5 w-5" />
            {hasUnreadNotifications && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rose-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => router.push(SETTINGS_ROUTE)}
            aria-label="설정"
            className="text-slate-400 dark:text-slate-500"
          >
            <SettingsIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <div className="flex flex-col gap-4">
          {recentlyEndedClass && recentlyEndedClass.courseId && (
            <QuickCheckInCard
              courseId={recentlyEndedClass.courseId}
              courseLabel={recentlyEndedClass.courseName ?? recentlyEndedClass.title}
              contextLabel="수업 직후 알림"
              question="새 과제 있나요?"
              classEndsAt={recentlyEndedClass.endsAt}
            />
          )}
          <FatigueCheckinCard
            initialScore={todayFatigueScore}
            onSubmit={async (score) => {
              const supabase = createClient();
              await saveTodayCheckin(supabase, score);
              setTodayFatigueScore(score);
            }}
          />

          {loadError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {loadError}
            </div>
          )}
          {!loadError && todayItems === null && (
            <p className="px-1 text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          )}
          {!loadError && todayItems !== null && (
            <TodaySchedule items={todayItems} deadlines={todayDeadlines ?? []} />
          )}
          {!loadError && upcomingAssignments !== null && (
            <div className="mt-4">
              <HomeCarousel
                panels={[
                  <UpcomingAssignments key="assignments" assignments={upcomingAssignments} />,
                  ...(upcomingExams && upcomingExams.length > 0
                    ? [<UpcomingExamCard key="exam" exams={upcomingExams} />]
                    : []),
                ]}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
