"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ClassMeetingsField, lastMeetingDurationMinutes } from "@/components/features/syllabus/ClassMeetingsField";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { createRoutine } from "@/lib/supabase/routines";
import { generateRoutineBlocks, saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile, updatePreferredClassDurationMinutes } from "@/lib/supabase/profile";
import type { ClassMeeting } from "@/components/features/syllabus/course";

// `/semester/routine/new` — 과외·동아리처럼 과목은 아니지만 매주 반복되는 일정을 새로 등록한다.
const SEMESTER_ROUTE = "/semester";

export default function NewRoutinePage() {
  const router = useRouter();
  const [name, setName] = useState("새 정기 일정");
  const [meetings, setMeetings] = useState<ClassMeeting[]>([]);
  const [classDurationMinutes, setClassDurationMinutes] = useState(75);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const profile = await loadProfile(supabase);
        if (!cancelled && profile) setClassDurationMinutes(profile.preferredClassDurationMinutes);
      } catch {
        // 못 불러와도 기본값(75분)으로 그냥 진행한다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit() {
    if (!name.trim()) {
      setSaveError("이름을 입력해주세요.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      const semester = await loadSemester(supabase);
      if (!semester) {
        throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
      }

      const { id: routineId } = await createRoutine(supabase, { name, meetings });

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
      }

      const blocks = generateRoutineBlocks(semester, [{ routineId, routineName: name, meetings }], user.id);
      await saveScheduleBlocks(supabase, blocks);

      const learnedDuration = lastMeetingDurationMinutes(meetings);
      if (learnedDuration) {
        updatePreferredClassDurationMinutes(supabase, learnedDuration).catch(() => {});
      }

      router.push(SEMESTER_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(SEMESTER_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">정기 일정 추가</h1>
      </div>
      <p className="px-4 pt-1 text-sm text-slate-500 dark:text-slate-400">
        과외·동아리처럼 과목은 아니지만 매주 반복되는 일정을 등록해요
      </p>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="flex flex-col gap-3">
          <EditableField label="이름" value={name} onChange={setName} alwaysEditing />
          <ClassMeetingsField
            meetings={meetings}
            onChange={setMeetings}
            alwaysEditing
            defaultDurationMinutes={classDurationMinutes}
            label="시간"
          />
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
