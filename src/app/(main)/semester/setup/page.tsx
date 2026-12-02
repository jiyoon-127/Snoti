"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ExamDateField } from "@/components/features/syllabus/ExamDateField";
import { GradeWeightsField } from "@/components/features/syllabus/GradeWeightsField";
import { ClassMeetingsField, lastMeetingDurationMinutes } from "@/components/features/syllabus/ClassMeetingsField";
import { AssignmentsField } from "@/components/features/syllabus/AssignmentsField";
import type { Course } from "@/components/features/syllabus/course";
import { createClient } from "@/lib/supabase/client";
import { saveCourses, setCoursesSemester } from "@/lib/supabase/courses";
import { saveSemester, semesterLabelFor } from "@/lib/supabase/semesters";
import { generateClassBlocks, saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadProfile, updatePreferences, updatePreferredClassDurationMinutes, updateSleepSchedule } from "@/lib/supabase/profile";
import { loadSemester } from "@/lib/supabase/semesters";
import {
  PreferredWindowsField,
} from "@/components/features/settings/PreferredWindowsField";
import { SleepScheduleField } from "@/components/features/settings/SleepScheduleField";
import type { PreferredWindow, SleepSchedule } from "@/lib/scheduling/placeStudyBlocks";
import { PlusIcon, XIcon } from "@/components/ui/icons";

// `/semester/setup` — 강의계획서 없이 학기·과목을 직접 입력 (스터디/온라인 강의/청강 등)
const SEMESTER_ROUTE = "/semester";
const MIDTERM_SUBSTITUTE_TITLE = "중간고사 대체 과제";
const FINAL_SUBSTITUTE_TITLE = "기말고사 대체 과제";

function createEmptyCourse(): Course {
  return {
    id: crypto.randomUUID(),
    name: "새 과목",
    assignmentsSummary: "",
    weights: { midterm: 0, final: 0, assignment: 0, other: 0 },
    weightsNeedsReview: false,
    meetings: [],
    meetingsNeedsReview: false,
    midtermDateIso: null,
    finalDateIso: null,
    rawAssignments: [],
    analysisFailed: false,
    analysisErrorMessage: null,
  };
}

export default function SemesterSetupPage() {
  const router = useRouter();
  const [semesterStart, setSemesterStart] = useState("");
  const [semesterEnd, setSemesterEnd] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const [courses, setCourses] = useState<Course[]>([]);
  const [preferredWindows, setPreferredWindows] = useState<PreferredWindow[]>([]);
  const [dailyMaxMinutesInput, setDailyMaxMinutesInput] = useState("");
  const [sleep, setSleep] = useState<SleepSchedule>({ bedtime: null, wakeTime: null });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // 수업 시간 추가 시 끝 시각을 자동으로 채워줄 기본 길이 — 사용자가 전에 설정해둔 값(없으면 75분).
  const [classDurationMinutes, setClassDurationMinutes] = useState(75);

  // 학기 기간/선호 학습 시간대/하루 최대 학습 시간은 전에 한 번 입력해둔 값이 있으면 그대로
  // 불러와서 채워준다 — 매 학기 새로 입력하지 않아도 되게.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const [profile, semester] = await Promise.all([
          loadProfile(supabase),
          loadSemester(supabase),
        ]);
        if (cancelled) return;
        if (profile) {
          setClassDurationMinutes(profile.preferredClassDurationMinutes);
          setPreferredWindows(profile.preferredWindows);
          setSleep(profile.sleep);
          if (profile.preferredDailyMaxMinutes !== null) {
            setDailyMaxMinutesInput(String(profile.preferredDailyMaxMinutes));
          }
        }
        if (semester) {
          setSemesterStart(semester.startDate);
          setSemesterEnd(semester.endDate);
          setCustomLabel(semester.customLabel ?? "");
        }
      } catch {
        // 못 불러와도 빈 값/기본값으로 그냥 진행한다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function patchCourse(id: string, patch: Partial<Course>) {
    setCourses((current) =>
      current.map((course) => (course.id === id ? { ...course, ...patch } : course))
    );
  }

  function addCourse() {
    setCourses((current) => [...current, createEmptyCourse()]);
  }

  function removeCourse(id: string) {
    setCourses((current) => current.filter((course) => course.id !== id));
  }

  async function handleSubmit() {
    if (!semesterStart || !semesterEnd) {
      setSaveError("학기 시작일과 종료일을 입력해주세요.");
      return;
    }
    // 과목 자체는 0개여도 되지만(학기 설정만 할 수도 있음), 과목을 등록했다면 수업 시간(요일)
    // 없이 저장되는 걸 막는다 — 요일 없이 등록되면 나중에 수정 화면에서 추가하기 헷갈려한다는
    // 피드백으로 구글폼 필수 입력처럼 여기서 막는다.
    const courseWithoutMeetings = courses.find((course) => course.meetings.length === 0);
    if (courseWithoutMeetings) {
      setSaveError(`"${courseWithoutMeetings.name}"의 요일을 선택해주세요.`);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();

      // 1) 과목·과제·수업 시간 저장 (과목이 0개면 그냥 빈 배열로 넘어간다)
      const savedCourses = await saveCourses(supabase, courses);

      // 2) 학기 시작/종료일 저장 — 이름 칸을 비워두면 null로 저장해서, 화면에선 자동 계산한
      // "N학기" 이름으로 보이게 한다(effectiveSemesterLabel).
      const semester = await saveSemester(supabase, {
        startDate: semesterStart,
        endDate: semesterEnd,
        customLabel: customLabel.trim() === "" ? null : customLabel.trim(),
      });
      // 방금 만든 과목은 이 학기 과목으로 정한다(0054).
      await setCoursesSemester(supabase, savedCourses.map((saved) => saved.id), semester.id);

      // 3) 학기 기간 동안 매주 반복되는 수업 일정을 schedule_blocks에 생성
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
      }

      const classBlocks = generateClassBlocks(
        { startDate: semesterStart, endDate: semesterEnd },
        savedCourses.map((saved) => ({
          courseId: saved.id,
          courseName: saved.name,
          meetings: saved.meetings,
        })),
        user.id
      );
      await saveScheduleBlocks(supabase, classBlocks);

      // 4) 선호 학습 시간대 · 하루 최대 학습 시간 저장
      const parsedDailyMax = Number(dailyMaxMinutesInput);
      await updatePreferences(supabase, {
        preferredWindows,
        preferredDailyMaxMinutes:
          dailyMaxMinutesInput && Number.isFinite(parsedDailyMax) ? parsedDailyMax : null,
      });
      // 수면 시간 — AI 배치가 이 시간을 피해서 공부를 넣는다(명세서 #26).
      await updateSleepSchedule(supabase, sleep);

      // 5) 방금 설정한 수업 길이를 "다음 기본값"으로 기억해둔다 (부가 기능이라 실패해도 무시).
      const learnedDuration = lastMeetingDurationMinutes(courses.flatMap((c) => c.meetings));
      if (learnedDuration) {
        updatePreferredClassDurationMinutes(supabase, learnedDuration).catch(() => {});
      }

      router.push(SEMESTER_ROUTE);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-4 pt-6">
        {/* 학기 탭의 학기 이름을 눌러도, "과목 추가 → 직접 입력하기"로 와도 이 화면이라 둘 다에 맞는 제목으로. */}
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">학기 설정</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          학기 기간·이름을 정하고, 강의계획서 없이 과목을 직접 추가할 수도 있어요
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-sm text-slate-400 dark:text-slate-500">학기 기간 (필수)</p>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="date"
              value={semesterStart}
              onChange={(event) => setSemesterStart(event.target.value)}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm"
            />
            <span className="text-slate-400 dark:text-slate-500">—</span>
            <input
              type="date"
              value={semesterEnd}
              onChange={(event) => setSemesterEnd(event.target.value)}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm"
            />
          </div>

          <p className="mt-3 text-sm text-slate-400 dark:text-slate-500">
            학기 이름 (선택)
          </p>
          <input
            type="text"
            value={customLabel}
            onChange={(event) => setCustomLabel(event.target.value)}
            placeholder={
              semesterStart ? `비워두면 "${semesterLabelFor(semesterStart)}"로 자동 표시돼요` : "비워두면 자동으로 계산해서 표시돼요"
            }
            className="mt-2 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm"
          />
        </div>

        <div className="mt-4">
          <PreferredWindowsField
            windows={preferredWindows}
            onChange={setPreferredWindows}
            dailyMaxMinutes={dailyMaxMinutesInput}
            onDailyMaxMinutesChange={setDailyMaxMinutesInput}
          />
        </div>

        <div className="mt-4">
          <SleepScheduleField sleep={sleep} onChange={setSleep} />
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {courses.map((course, index) => (
            <div key={course.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  과목 {index + 1}
                </p>
                <button
                  type="button"
                  onClick={() => removeCourse(course.id)}
                  aria-label={`${course.name} 삭제`}
                  className="text-slate-300 dark:text-slate-600"
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2 flex flex-col gap-3">
                <EditableField
                  label="과목명"
                  value={course.name}
                  onChange={(next) => patchCourse(course.id, { name: next })}
                  alwaysEditing
                />
                <ClassMeetingsField
                  meetings={course.meetings}
                  onChange={(next) => patchCourse(course.id, { meetings: next })}
                  alwaysEditing
                  defaultDurationMinutes={classDurationMinutes}
                />
                <ExamDateField
                  label="중간고사"
                  examDateIso={course.midtermDateIso}
                  assignments={course.rawAssignments}
                  substituteTitle={MIDTERM_SUBSTITUTE_TITLE}
                  onChangeExamDate={(next) => patchCourse(course.id, { midtermDateIso: next })}
                  onChangeAssignments={(next) => patchCourse(course.id, { rawAssignments: next })}
                  alwaysEditing
                />
                <ExamDateField
                  label="기말고사"
                  examDateIso={course.finalDateIso}
                  assignments={course.rawAssignments}
                  substituteTitle={FINAL_SUBSTITUTE_TITLE}
                  onChangeExamDate={(next) => patchCourse(course.id, { finalDateIso: next })}
                  onChangeAssignments={(next) => patchCourse(course.id, { rawAssignments: next })}
                  alwaysEditing
                />
                <AssignmentsField
                  assignments={course.rawAssignments}
                  onChange={(next) => patchCourse(course.id, { rawAssignments: next })}
                  alwaysEditing
                />
                <GradeWeightsField
                  weights={course.weights}
                  onChange={(next) => patchCourse(course.id, { weights: next })}
                  alwaysEditing
                />
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={addCourse}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-4 text-sm font-semibold text-slate-500 dark:text-slate-400"
          >
            <PlusIcon className="h-4 w-4" />
            과목 추가
          </button>
        </div>

        {saveError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}
      </div>

      <div className="px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSaving}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSaving ? "저장 중..." : "완료"}
        </button>
      </div>
    </div>
  );
}
