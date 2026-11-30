"use client";

import { useEffect, useState } from "react";
import localFont from "next/font/local";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";
import { QuickCheckInCard } from "@/components/features/home/QuickCheckInCard";
import { FatigueCheckinCard } from "@/components/features/home/FatigueCheckinCard";
import { TodaySchedule } from "@/components/features/home/TodaySchedule";
import { UpcomingAssignments } from "@/components/features/home/UpcomingAssignments";
import { UpcomingExamCard } from "@/components/features/home/UpcomingExamCard";
import { HomeCarousel } from "@/components/features/home/HomeCarousel";
import { GettingStartedCard } from "@/components/features/home/GettingStartedCard";
import { MissedStudyCard } from "@/components/features/home/MissedStudyCard";
import { loadGettingStartedStatus, type GettingStartedStatus } from "@/lib/supabase/gettingStarted";
import { SettingsIcon, BellIcon, FlameIcon, ClipboardIcon, PlayIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadCalendarDisplayBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { loadStreakInfo, type StreakInfo } from "@/lib/supabase/streak";
import { loadProfile } from "@/lib/supabase/profile";
import { loadTodayCheckin, saveTodayCheckin } from "@/lib/supabase/checkins";
import { loadUnreadCount } from "@/lib/supabase/notifications";
import { loadUpcomingAssignments, type UpcomingAssignment } from "@/lib/supabase/upcomingAssignments";
import { loadUpcomingExam, type UpcomingExam } from "@/lib/supabase/upcomingExam";
import {
  loadClassCheckinSuppression,
  checkinDismissalKey,
  type ClassCheckinSuppression,
} from "@/lib/supabase/classCheckinDismissals";
import { toDateOnly } from "@/lib/scheduling/format";
import { useCurrentMinute } from "@/hooks/useCurrentMinute";
import { reportClientError } from "@/lib/errorReporting";

const pretendard = localFont({
  src: "../../../../public/fonts/PretendardVariable.woff2",
  display: "swap",
  weight: "100 900",
  fallback: ["Noto Sans KR", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
});

// `/home` — 홈 대시보드 (ui_designs/09_home.png)
const DEFAULT_USER_NAME = "사용자";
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
  const now = useCurrentMinute();
  const currentHour = Math.floor(now / 3600000);
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [todayItems, setTodayItems] = useState<UiScheduleBlock[] | null>(null);
  const [checkinSuppression, setCheckinSuppression] = useState<ClassCheckinSuppression>({
    dismissedPairs: new Set(),
    mutedCourseIds: new Set(),
  });
  const [upcomingAssignments, setUpcomingAssignments] = useState<UpcomingAssignment[] | null>(null);
  const [upcomingExams, setUpcomingExams] = useState<UpcomingExam[] | null>(null);
  // 시험 14일 전 ~ 시험 주간(일요일)까지만 "시험 계획" 버튼을 보여준다 (isExamPlanPeriod).
  const [showExamPlan, setShowExamPlan] = useState(false);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [todayFatigueScore, setTodayFatigueScore] = useState<number | null>(null);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);
  // 처음 온 사람용 "시작하기" 카드 — 학기·과목이 없을 때만 보인다. 확인에 실패하면 null로 두고 카드를 안 띄운다.
  const [gettingStarted, setGettingStarted] = useState<GettingStartedStatus | null>(null);
  const [hasSleep, setHasSleep] = useState(false);
  // 이름/스트릭은 따로 더 빨리 끝나는 요청이라, 이것만 보고 로딩을 끝내면 "오늘 컨디션 체크
  // 했는지" 아직 모르는 채로 화면이 한 번 그려진다 — 기본값 null이라 일단 체크인 카드가
  // 떴다가, 뒤늦게 진짜 값이 도착하면 사라지는 깜빡임이 생겼다. 필요한 데이터가 전부 도착한
  // 뒤 한 번에 그리도록, 로딩 종료 시점을 이 값 하나로 통일한다.
  const [isReady, setIsReady] = useState(false);

  const [googleRevision,setGoogleRevision]=useState(0);
  useEffect(()=>{
    const updated=()=>setGoogleRevision(n=>n+1);
    window.addEventListener("google-calendar-synced",updated);
    return ()=>window.removeEventListener("google-calendar-synced",updated);
  },[]);
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const loadedAt = Date.now();
        const today = toDateOnly(new Date(loadedAt).toISOString());
        // 일정 조회가 실패해도 이름과 스트릭은 각각 불러온 결과를 표시한다.
        const headerPromise = Promise.allSettled([loadProfile(supabase), loadStreakInfo(supabase)]).then(([profile, streak]) => {
          if (cancelled) return;
          setUserName(profile.status === "fulfilled" ? profile.value?.displayName ?? DEFAULT_USER_NAME : DEFAULT_USER_NAME);
          setHasSleep(profile.status === "fulfilled" && Boolean(profile.value?.sleep.bedtime));
          if (streak.status === "fulfilled") setStreak(streak.value);
        });
        const [
          scheduleResult,
          upcomingResult,
          upcomingExamsResult,
          todayCheckin,
          unreadCount,
          gettingStartedResult,
        ] = await Promise.all([
          loadCalendarDisplayBlocks(supabase, { from: today, to: today }),
          loadUpcomingAssignments(supabase),
          loadUpcomingExam(supabase),
          loadTodayCheckin(supabase),
          loadUnreadCount(supabase),
          loadGettingStartedStatus(supabase).catch(() => null),
          headerPromise,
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
          setLoadedDate(today);
          setLoadError(null);
          setCheckinSuppression(suppressionResult);
          setUpcomingAssignments(upcomingResult);
          setUpcomingExams(upcomingExamsResult.exams);
          setShowExamPlan(upcomingExamsResult.showExamPlan);
          setTodayFatigueScore(todayCheckin?.fatigueScore ?? null);
          setHasUnreadNotifications(unreadCount > 0);
          setGettingStarted(gettingStartedResult);
          setIsReady(true);
        }
      } catch (error) {
        reportClientError("home", error);
        if (!cancelled) {
          // headerPromise가 아직 안 끝났을 수도 있어서(실패한 건 다른 요청일 수 있음)
          // userName이 비어 있으면 일단 기본값으로 채워서, 로딩이 끝나자마자 "null님"처럼
          // 보이지 않게 한다 — 나중에 headerPromise가 늦게 끝나면 실제 이름으로 덮어써진다.
          setUserName((current) => current ?? DEFAULT_USER_NAME);
          setLoadError(
            error instanceof Error ? error.message : "오늘 일정을 불러오지 못했어요."
          );
          setIsReady(true);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [currentHour, googleRevision]);

  // 필요한 데이터가 전부 도착할 때까지는 로딩 화면을 표시한다 (아래 isReady 주석 참고).
  if (!isReady) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const recentlyEndedClass = todayItems ? findRecentlyEndedClass(todayItems, checkinSuppression) : null;

  return (
    <div className={`${pretendard.className} mx-auto flex w-full max-w-3xl flex-1 flex-col`}>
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

      {/* 머리(로고·이름)와 "오늘의 일정" 사이가 너무 붙어 보인다는 피드백으로 위 여백을 넓혔다(pt-6 → pt-8). */}
      <div className="flex-1 overflow-y-auto px-4 pt-8 pb-24">
        <div className="flex flex-col gap-4">
          {loadError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {loadError}
            </div>
          )}
          {!loadError && todayItems === null && (
            <p className="px-1 text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          )}
          {/* 컨디션은 원래처럼 오늘 일정 바로 위에서 묻는다 — 맨 아래로 옮겼다가 되돌렸다(2026-11-18). */}
          {loadedDate === toDateOnly(new Date(now).toISOString()) && (
            <FatigueCheckinCard
              key={loadedDate}
              initialScore={todayFatigueScore}
              onSubmit={async (score) => {
                const supabase = createClient();
                await saveTodayCheckin(supabase, score);
                setTodayFatigueScore(score);
              }}
            />
          )}
          {/* 오늘의 일정에서 옆으로 넘기면 다가오는 과제, 시험 기간엔 그다음에 시험 일정이 나온다.
              예전엔 과제·시험 칸이 "바로 집중하기" 아래에 따로 있었다(2026-11-18 합침). */}
          {!loadError && todayItems !== null && (
            <HomeCarousel
              panels={[
                <TodaySchedule
                  key="today"
                  items={todayItems}
                  deadlines={upcomingAssignments?.filter((assignment) => assignment.dueDate === loadedDate) ?? []}
                  rightAction={
                    showExamPlan && (
                      <Link
                        href="/exams"
                        className="inline-flex min-h-11 items-center gap-1 rounded-full bg-rose-50 px-3 text-xs font-bold text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
                      >
                        <ClipboardIcon className="h-4 w-4" />
                        시험 계획
                      </Link>
                    )
                  }
                />,
                ...(upcomingAssignments !== null
                  ? [<UpcomingAssignments key="assignments" assignments={upcomingAssignments} />]
                  : []),
                ...(upcomingExams && upcomingExams.length > 0
                  ? [<UpcomingExamCard key="exam" exams={upcomingExams} />]
                  : []),
              ]}
            />
          )}

          {gettingStarted && !(gettingStarted.hasSemester && gettingStarted.hasCourses) && (
            <GettingStartedCard
              hasSemester={gettingStarted.hasSemester}
              hasCourses={gettingStarted.hasCourses}
              hasSleep={hasSleep}
            />
          )}
          <MissedStudyCard />
          {recentlyEndedClass && recentlyEndedClass.courseId && (
            <QuickCheckInCard
              courseId={recentlyEndedClass.courseId}
              courseLabel={recentlyEndedClass.courseName ?? recentlyEndedClass.title}
              contextLabel="수업 직후 알림"
              question="새 과제 있나요?"
              classEndsAt={recentlyEndedClass.endsAt}
            />
          )}

          {/* 미리 짜둔 일정 없이, 지금 당장 집중하고 싶을 때 바로 시작하는 입구 — 끝나면
              /focus/log에서 무슨 과목·과제였는지 나중에 고르게 한다. 오늘 일정을 먼저 보고
              "지금 할 게 없네" 싶을 때 바로 누르도록 일정 아래에 둔다. */}
          <Link
            href="/focus?mode=stopwatch"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 py-3 text-sm font-bold text-sky-600 dark:text-sky-400"
          >
            <PlayIcon className="h-4 w-4" />
            바로 집중하기
          </Link>
        </div>
      </div>
    </div>
  );
}
