"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { HelpText } from "@/components/ui/HelpText";
import { ExamDateField } from "@/components/features/syllabus/ExamDateField";
import { GradeWeightsField } from "@/components/features/syllabus/GradeWeightsField";
import { ClassMeetingsField, lastMeetingDurationMinutes } from "@/components/features/syllabus/ClassMeetingsField";
import { AssignmentsField } from "@/components/features/syllabus/AssignmentsField";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import type { Course } from "@/components/features/syllabus/course";
import { createClient } from "@/lib/supabase/client";
import {
  fillCourseFromSyllabus,
  loadCourseAssignmentsForMerge,
  loadCourseSummaries,
  saveCourses,
  setCoursesSemester,
} from "@/lib/supabase/courses";
import { saveSemester, startNewSemester, loadSemester } from "@/lib/supabase/semesters";
import { generateClassBlocks, regenerateClassBlocksForCourse, saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { matchCourseIdByName } from "@/lib/scheduling/courseNameMatch";
import { planAssignmentMerge } from "@/lib/syllabus/assignmentMatch";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";
import { loadProfile, updatePreferredClassDurationMinutes } from "@/lib/supabase/profile";

// `/semester/review` — AI 분석 결과 확인·검수 (ui_designs/03_result.png)
const UPLOAD_ROUTE = "/semester/upload";
const NEXT_ROUTE = "/semester/schedule-preview";

// 학기 시작/종료일은 이 확정 화면에서 입력받는다.
const MIDTERM_SUBSTITUTE_TITLE = "중간고사 대체 과제";
const FINAL_SUBSTITUTE_TITLE = "기말고사 대체 과제";
// "어디에 저장할까요?" — 새 과목으로 추가하거나, 이미 있는 과목(예: KLMS로 만든 이름만 있는 과목)에 채운다.
const NEW_COURSE = "new";

// 기존 과목에 채울 때, 같은 날 마감인데 이름이 달라 보이는 과제는 추가할지 물어본다(assignmentMatch.ts).
type AssignmentQuestion = {
  key: string;
  courseName: string;
  incoming: AssignmentInput;
  existingTitles: string[];
  add: boolean;
};
type FillPlan = { courseLocalId: string; targetId: string; add: AssignmentInput[] };

export default function SyllabusReviewPage() {
  const router = useRouter();
  const {
    courses: contextCourses,
    setCourses: setContextCourses,
    isNewSemester,
    setIsNewSemester,
  } = useSyllabusUpload();
  const [courses, setCourses] = useState<Course[]>(contextCourses ?? []);
  const [courseIndex, setCourseIndex] = useState(0);
  // 학기 날짜는 미리 채우지 않는다 — 예전엔 봄학기 날짜가 들어 있어서, 못 보고 넘어가면 일정이 엉뚱한 기간에 만들어졌다.
  const [semesterStart, setSemesterStart] = useState("");
  const [semesterEnd, setSemesterEnd] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [classDurationMinutes, setClassDurationMinutes] = useState(75);
  const [existingCourses, setExistingCourses] = useState<{ id: string; name: string }[]>([]);
  // 과목(분석 결과)별 저장할 곳 — 고른 적 없으면 이름이 같거나 비슷한 기존 과목, 없으면 새 과목.
  const [fillTargets, setFillTargets] = useState<Record<string, string>>({});
  const [questions, setQuestions] = useState<{ items: AssignmentQuestion[]; plans: FillPlan[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const [profile, existing] = await Promise.all([
          loadProfile(supabase),
          loadCourseSummaries(supabase).catch(() => []),
        ]);
        if (cancelled) return;
        if (profile) setClassDurationMinutes(profile.preferredClassDurationMinutes);
        setExistingCourses(existing.map(({ id, name }) => ({ id, name })));
      } catch {
        // 못 불러와도 기본값(75분)으로 그냥 진행한다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 분석 결과 없이(예: 새로고침, 직접 접근) 이 화면에 들어온 경우 업로드로 되돌린다
  useEffect(() => {
    if (!contextCourses || contextCourses.length === 0) {
      router.replace(UPLOAD_ROUTE);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 이미 등록된 학기가 있으면(예: 강의계획서를 여러 번 업로드하는 경우) 그 값을 채운다.
  // 단, "다음 학기 시작하기"로 들어온 경우엔 지난 학기 날짜를 그대로 채우면 안 되니 비워 둔다.
  useEffect(() => {
    if (isNewSemester) return;
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const semester = await loadSemester(supabase);
        if (!cancelled && semester) {
          setSemesterStart(semester.startDate);
          setSemesterEnd(semester.endDate);
        }
      } catch {
        // 불러오기 실패해도 사용자가 직접 입력하면 되니 조용히 무시한다
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (courses.length === 0) {
    return null;
  }

  const course = courses[courseIndex];
  const isFirstCourse = courseIndex === 0;

  function targetFor(item: Course): string {
    const chosen = fillTargets[item.id];
    if (chosen && (chosen === NEW_COURSE || existingCourses.some((existing) => existing.id === chosen))) return chosen;
    // "다음 학기 시작하기"로 왔으면 있는 과목은 모두 지난 학기 것 — 같은 이름(재수강 등)이라고 자동으로 채우면
    // 지난 학기 과목을 덮어쓰게 되니, 새 과목을 기본으로 한다(직접 고르는 건 그대로 된다).
    if (isNewSemester) return NEW_COURSE;
    return matchCourseIdByName(item.name, existingCourses) ?? NEW_COURSE;
  }
  const isLastCourse = courseIndex === courses.length - 1;

  function patchCourse(patch: Partial<Course>) {
    setCourses((current) =>
      current.map((item, index) =>
        index === courseIndex ? { ...item, ...patch } : item
      )
    );
  }

  function handlePrevious() {
    if (isFirstCourse) {
      router.push(UPLOAD_ROUTE);
      return;
    }
    setCourseIndex((index) => index - 1);
  }

  async function handleConfirm() {
    // 구글폼 필수 입력처럼, 이 과목의 요일을 안 골랐으면 다음 과목으로도 최종 저장으로도
    // 못 넘어가게 막는다 — AI가 분석 실패해서 비어있거나, 사용자가 실수로 다 지운 경우 둘 다 해당.
    if (course.meetings.length === 0) {
      setSaveError("요일을 선택해주세요.");
      return;
    }
    setSaveError(null);

    if (!isLastCourse) {
      setCourseIndex((index) => index + 1);
      return;
    }

    if (!semesterStart || !semesterEnd || semesterStart >= semesterEnd) {
      setSaveError("학기 시작일과 종료일을 입력해주세요. 종료일은 시작일보다 뒤여야 해요.");
      return;
    }

    const fillTargetIds = courses.map(targetFor).filter((target) => target !== NEW_COURSE);
    if (new Set(fillTargetIds).size !== fillTargetIds.length) {
      setSaveError("같은 기존 과목을 두 번 골랐어요. 과목마다 다른 곳에 저장해주세요.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      // 기존 과목에 채울 과목은 과제 겹침부터 확인한다 — 물어볼 게 있으면 확인 창을 띄우고 저장은 거기서 이어간다.
      const supabase = createClient();
      const plans: FillPlan[] = [];
      const items: AssignmentQuestion[] = [];
      for (const item of courses) {
        const targetId = targetFor(item);
        if (targetId === NEW_COURSE) continue;
        const plan = planAssignmentMerge(item.rawAssignments, await loadCourseAssignmentsForMerge(supabase, targetId));
        plans.push({ courseLocalId: item.id, targetId, add: plan.add });
        plan.ask.forEach((ask, index) =>
          items.push({
            key: `${item.id}-${index}`,
            courseName: existingCourses.find((existing) => existing.id === targetId)?.name ?? item.name,
            incoming: ask.incoming,
            existingTitles: ask.existing.map((existing) => existing.title),
            add: true,
          })
        );
      }
      if (items.length > 0) {
        setQuestions({ items, plans });
        setIsSaving(false);
        return;
      }
      await saveAll(plans, []);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  // 확인 창에서 고른 과제(추가하기로 한 것)를 각 과목 계획에 더해 저장한다.
  async function confirmQuestions() {
    if (!questions) return;
    const { items, plans } = questions;
    setQuestions(null);
    setIsSaving(true);
    try {
      await saveAll(plans, items);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  async function saveAll(plans: FillPlan[], answered: AssignmentQuestion[]) {
    try {
      const supabase = createClient();
      const newCourses = courses.filter((item) => targetFor(item) === NEW_COURSE);

      // 1) 새 과목의 과목·과제·수업 시간 저장 (방금 생성된 과목의 실제 DB id를 돌려받는다)
      const savedCourses = await saveCourses(supabase, newCourses);

      // 2) 학기 시작/종료일 저장 — "다음 학기 시작하기"로 왔으면 지금 학기를 지난 학기로 넘기고 새로 만든다
      const semester = isNewSemester
        ? await startNewSemester(supabase, { startDate: semesterStart, endDate: semesterEnd })
        : await saveSemester(supabase, { startDate: semesterStart, endDate: semesterEnd });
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
      // 모두 기존 과목에 채우는 경우엔 새로 만들 수업 일정이 없다.
      if (classBlocks.length > 0) await saveScheduleBlocks(supabase, classBlocks);

      // 4) 기존 과목에 채우기 — 이름은 그대로, 시험 날짜·평가 비율·수업 시간은 강의계획서대로, 과제는 겹치지 않는 것만.
      for (const plan of plans) {
        const item = courses.find((candidate) => candidate.id === plan.courseLocalId)!;
        const extra = answered
          .filter((question) => question.add && question.key.startsWith(`${item.id}-`))
          .map((question) => question.incoming);
        await fillCourseFromSyllabus(supabase, {
          courseId: plan.targetId,
          course: item,
          assignmentsToAdd: [...plan.add, ...extra],
        });
        await regenerateClassBlocksForCourse(supabase, {
          courseId: plan.targetId,
          courseName: existingCourses.find((existing) => existing.id === plan.targetId)?.name ?? item.name,
          meetings: item.meetings,
          semester: { startDate: semesterStart, endDate: semesterEnd },
        });
      }

      // 방금 확정한 수업 길이를 "다음 기본값"으로 기억해둔다 (부가 기능이라 실패해도 무시).
      const learnedDuration = lastMeetingDurationMinutes(courses.flatMap((c) => c.meetings));
      if (learnedDuration) {
        updatePreferredClassDurationMinutes(supabase, learnedDuration).catch(() => {});
      }

      setContextCourses(courses);
      setIsNewSemester(false);
      router.push(NEXT_ROUTE);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  // 위에서 입력한 학기 기간 — 시험·과제 날짜가 이 밖이면(예: 2027년으로 읽힘) 주황색으로 표시한다.
  const reviewSemester =
    semesterStart && semesterEnd && semesterStart < semesterEnd
      ? { startDate: semesterStart, endDate: semesterEnd }
      : undefined;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            분석 결과 확인
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {course.name} · {courseIndex + 1}/{courses.length}
          </p>
        </div>
        {course.weightsNeedsReview && (
          <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-600 dark:text-amber-400">
            검토 필요
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {course.analysisFailed && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            <p className="font-bold">이 파일은 분석에 실패했어요</p>
            <p className="mt-1">
              {course.analysisErrorMessage ?? "강의계획서를 분석하지 못했어요. 잠시 후 다시 시도해주세요."}
            </p>
            <p className="mt-1 text-rose-500/80 dark:text-rose-400/80">
              아래 항목들은 직접 입력해야 해요. 처음부터 다시 시도하려면 &quot;이전&quot;을 눌러 다시 업로드해주세요.
            </p>
          </div>
        )}
        <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-sm text-slate-400 dark:text-slate-500">학기 기간</p>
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
        </div>

        {existingCourses.length > 0 && (
          <div className="mt-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-sm text-slate-400 dark:text-slate-500">어디에 저장할까요?</p>
            <select
              value={targetFor(course)}
              onChange={(event) => setFillTargets((current) => ({ ...current, [course.id]: event.target.value }))}
              disabled={isSaving}
              aria-label="저장할 곳"
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50"
            >
              <option value={NEW_COURSE}>새 과목으로 추가</option>
              {existingCourses.map((existing) => (
                <option key={existing.id} value={existing.id}>
                  기존 과목에 채우기: {existing.name}
                </option>
              ))}
            </select>
            {targetFor(course) !== NEW_COURSE && (
              <HelpText
                className="mt-2"
                size="xs"
                text="아래 내용으로 이 과목을 채워요"
                more="과목 이름은 그대로 두고, 수업 시간·시험 날짜·평가 비율은 아래 내용으로 바뀌어요. 과제는 이미 있는 것과 겹치지 않는 것만 더해요."
              />
            )}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-3">
          <EditableField
            key={`${course.id}-name`}
            label="과목명"
            value={course.name}
            onChange={(next) => patchCourse({ name: next })}
          />
          <ClassMeetingsField
            key={`${course.id}-meetings`}
            meetings={course.meetings}
            needsReview={course.meetingsNeedsReview}
            onChange={(next) =>
              patchCourse({ meetings: next, meetingsNeedsReview: false })
            }
            alwaysEditing
            defaultDurationMinutes={classDurationMinutes}
          />
          <ExamDateField
            key={`${course.id}-midterm`}
            label="중간고사"
            examDateIso={course.midtermDateIso}
            assignments={course.rawAssignments}
            substituteTitle={MIDTERM_SUBSTITUTE_TITLE}
            onChangeExamDate={(next) => patchCourse({ midtermDateIso: next })}
            onChangeAssignments={(next) => patchCourse({ rawAssignments: next })}
            alwaysEditing
            semester={reviewSemester}
          />
          <ExamDateField
            key={`${course.id}-final`}
            label="기말고사"
            examDateIso={course.finalDateIso}
            assignments={course.rawAssignments}
            substituteTitle={FINAL_SUBSTITUTE_TITLE}
            onChangeExamDate={(next) => patchCourse({ finalDateIso: next })}
            onChangeAssignments={(next) => patchCourse({ rawAssignments: next })}
            alwaysEditing
            semester={reviewSemester}
          />
          <AssignmentsField
            key={`${course.id}-assignments`}
            assignments={course.rawAssignments}
            onChange={(next) => patchCourse({ rawAssignments: next })}
            alwaysEditing
            semester={reviewSemester}
          />
          <GradeWeightsField
            key={`${course.id}-weights`}
            weights={course.weights}
            needsReview={course.weightsNeedsReview}
            onChange={(next) =>
              patchCourse({ weights: next, weightsNeedsReview: false })
            }
            alwaysEditing
          />
        </div>

        {saveError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handlePrevious}
          disabled={isSaving}
          className="rounded-xl bg-slate-100 dark:bg-slate-800 px-6 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
        >
          이전
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isSaving}
          className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSaving ? "저장 중..." : "확정하기"}
        </button>
      </div>

      {questions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-questions-title"
            className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 dark:bg-slate-900"
          >
            <h2 id="assignment-questions-title" className="text-lg font-bold text-slate-900 dark:text-slate-50">
              같은 날 마감인 과제가 이미 있어요
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              이름이 달라서 같은 과제인지 모르겠어요. 강의계획서의 과제도 추가할 것만 골라주세요.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {questions.items.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-3 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={item.add}
                    onChange={(event) =>
                      setQuestions((current) =>
                        current && {
                          ...current,
                          items: current.items.map((question) =>
                            question.key === item.key ? { ...question, add: event.target.checked } : question
                          ),
                        }
                      )
                    }
                    className="mt-1"
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-slate-900 dark:text-slate-50">
                      {item.incoming.title} 추가
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {item.courseName} · {item.incoming.dueDate} 마감 · 이미 있는 과제: {item.existingTitles.join(", ")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setQuestions(null)}
                className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                취소
              </button>
              <button
                type="button"
                onClick={confirmQuestions}
                className="flex-1 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
              >
                확인하고 저장
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
