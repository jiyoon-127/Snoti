"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { formatMinutesKorean } from "@/lib/duration";
import {
  loadCourseSummaries,
  loadCourseAssignmentOptions,
  type SavedCourseSummary,
  type CourseAssignmentOption,
} from "@/lib/supabase/courses";
import { logAdHocStudyBlock } from "@/lib/supabase/scheduleBlocks";
import { loadStreakInfo } from "@/lib/supabase/streak";
import { withCourseBracket } from "@/lib/scheduling/format";

// `/focus/log` — "그냥 집중하기"(스톱워치)를 완료한 뒤, 무슨 과목·과제를 했는지 골라서
// schedule_blocks에 기록한다. 일정에 미리 묶여있던 집중이 아니라서(블록이 아예 없음), 여기서
// 처음으로 블록을 만든다(logAdHocStudyBlock).
const BACK_ROUTE = "/home";
const COMPLETE_ROUTE = "/focus/complete";
const GENERAL_STUDY_VALUE = "__general__";

export default function FocusLogPage({
  searchParams,
}: {
  searchParams: Promise<{ minutes?: string }>;
}) {
  const router = useRouter();
  const { minutes } = use(searchParams);
  // 1분 미만은 집중 화면에서 이미 막는다. 주소로 0분이 와도 1분으로 올리지 않고, 저장할 때 안내가 뜬다.
  const elapsedMinutes = Math.max(0, Math.round(Number(minutes) || 0));

  const [courses, setCourses] = useState<SavedCourseSummary[] | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [assignmentOptions, setAssignmentOptions] = useState<CourseAssignmentOption[]>([]);
  const [selectedTask, setSelectedTask] = useState(GENERAL_STUDY_VALUE);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const result = await loadCourseSummaries(supabase);
        if (!cancelled) setCourses(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "과목을 불러오지 못했어요.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 과목을 고르면 그 과목의 (아직 안 끝난) 과제 목록을 새로 불러온다. "무엇을 했는지" 선택
  // 초기화는 과목 <select>의 onChange(아래 handleCourseChange)에서 바로 처리한다 — 이펙트
  // 안에서 setState를 즉시 호출하면 렌더가 연쇄적으로 일어나서 지양해야 한다.
  useEffect(() => {
    if (!selectedCourseId) return;

    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const options = await loadCourseAssignmentOptions(supabase, selectedCourseId);
        if (!cancelled) setAssignmentOptions(options);
      } catch {
        // 과제 목록을 못 불러와도 "그냥 공부"로는 계속 저장할 수 있으니 조용히 넘어간다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedCourseId]);

  function handleCourseChange(courseId: string) {
    setSelectedCourseId(courseId);
    setSelectedTask(GENERAL_STUDY_VALUE);
    setAssignmentOptions([]);
  }

  async function handleSave() {
    if (!selectedCourseId) return;
    const course = courses?.find((c) => c.id === selectedCourseId);
    if (!course) return;

    const assignment =
      selectedTask !== GENERAL_STUDY_VALUE
        ? assignmentOptions.find((a) => a.id === selectedTask)
        : null;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      const before = await loadStreakInfo(supabase);

      const endsAt = new Date();
      const startsAt = new Date(endsAt.getTime() - elapsedMinutes * 60000);
      const title = assignment ? withCourseBracket(course.name, assignment.title) : course.name;

      const saved = await logAdHocStudyBlock(supabase, {
        title,
        courseId: selectedCourseId,
        assignmentId: assignment?.id ?? null,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        actualMinutes: elapsedMinutes,
      });

      const query = new URLSearchParams({
        title,
        estimated: String(elapsedMinutes),
        actual: String(elapsedMinutes),
        streakBefore: String(before.currentStreakDays),
        blockId: saved.id,
        adHoc: "1",
      });
      router.push(`${COMPLETE_ROUTE}?${query.toString()}`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
      setIsSaving(false);
    }
  }

  if (!loadError && courses === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(BACK_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">뭘 하셨어요?</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {formatMinutesKorean(elapsedMinutes)} 집중했어요
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {courses && courses.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            먼저 과목을 등록해야 어떤 과목인지 고를 수 있어요.
          </p>
        )}

        {courses && courses.length > 0 && (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">과목</p>
              <select
                value={selectedCourseId}
                onChange={(event) => handleCourseChange(event.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
              >
                <option value="">과목을 선택하세요</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedCourseId && (
              <div>
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">무엇을 하셨어요?</p>
                <select
                  value={selectedTask}
                  onChange={(event) => setSelectedTask(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                >
                  <option value={GENERAL_STUDY_VALUE}>그냥 공부</option>
                  {assignmentOptions.map((assignment) => (
                    <option key={assignment.id} value={assignment.id}>
                      {assignment.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {saveError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}
      </div>

      <div className="px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleSave}
          disabled={!selectedCourseId || isSaving}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSaving ? "저장 중..." : "저장하기"}
        </button>
      </div>
    </div>
  );
}
