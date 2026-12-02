"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, CameraIcon } from "@/components/ui/icons";
import { ClassMeetingsField } from "@/components/features/syllabus/ClassMeetingsField";
import type { ClassMeeting } from "@/components/features/syllabus/course";
import { createClient } from "@/lib/supabase/client";
import { createNamedCourse, loadCoursesWithMeetings, replaceCourseMeetings } from "@/lib/supabase/courses";
import { regenerateClassBlocksForCourse } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { resizeImageFile } from "@/lib/image/resizeImage";
import { matchCourseIdByName } from "@/lib/scheduling/courseNameMatch";
import type { TimetableCourse } from "@/lib/timetable/extract";

// `/semester/timetable` — 시간표 캡처 한 장으로 과목을 만들거나 기존 과목의 수업 시간을 채운다.
// KLMS에서 가져와 이름만 있는 과목(수업 시간이 비어 있음)을 한 번에 채우려고 만들었다.
// AI가 읽은 결과는 바로 저장하지 않고, 과목마다 "기존 과목에 채우기 / 새 과목 만들기 / 건너뛰기"를 확인받는다.
// 기존 과목에 이미 수업 시간이 있으면 새 시간으로 바꾼다(사용자 결정, 2026-12-02) — 바뀌기 전 시간을 함께 보여준다.
const SEMESTER_ROUTE = "/semester";
const NEW_COURSE = "new";
const SKIP = "skip";
const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

type ExistingCourse = { id: string; name: string; meetings: ClassMeeting[] };
type Row = { key: string; readName: string; target: string; newName: string; meetings: ClassMeeting[] };

function formatMeetings(meetings: ClassMeeting[]): string {
  return [...meetings]
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
    .map((meeting) => `${WEEKDAY_LABELS[meeting.weekday]} ${meeting.startTime}–${meeting.endTime}`)
    .join(", ");
}

export default function TimetablePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [courses, setCourses] = useState<ExistingCourse[] | null>(null);
  const [phase, setPhase] = useState<"pick" | "reading" | "review" | "saving" | "done">("pick");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ saved: number; hasSemester: boolean } | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  // 드래그가 자식 요소들 사이를 넘나들 때마다 enter/leave가 반복돼서, 0이 될 때만 강조를 끈다(강의계획서 업로드와 같은 방식).
  const dragDepthRef = useRef(0);
  // 붙여넣기(Ctrl+V)는 창 전체에서 받는데, 항상 최신 상태(과목 목록·단계)로 처리하도록 최신 함수를 담아 둔다.
  const acceptFileRef = useRef<(file: File | undefined) => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    loadCoursesWithMeetings(createClient())
      .then((list) => {
        if (!cancelled) setCourses(list);
      })
      .catch(() => {
        if (!cancelled) setCourses([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handlePicked(file: File | undefined) {
    if (!file) return;
    setPhase("reading");
    setError(null);
    try {
      const formData = new FormData();
      formData.append("image", file.type.startsWith("image/") ? await resizeImageFile(file) : file);
      const response = await fetch("/api/semester/timetable", { method: "POST", body: formData });
      const body = (await response.json().catch(() => null)) as { courses?: TimetableCourse[]; error?: string } | null;
      if (!response.ok || !body?.courses) throw new Error(body?.error ?? "시간표를 읽지 못했어요.");
      if (body.courses.length === 0) {
        throw new Error("시간표에서 과목을 찾지 못했어요. 시간표 화면 전체가 보이게 캡처해서 다시 올려주세요.");
      }
      const existing = courses ?? [];
      setRows(
        body.courses.map((course, index) => {
          const matchedId = matchCourseIdByName(course.name, existing);
          return {
            key: `${index}-${course.name}`,
            readName: course.name,
            target: matchedId ?? NEW_COURSE,
            newName: course.name,
            meetings: course.meetings,
          };
        })
      );
      setPhase("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "시간표를 읽지 못했어요.");
      setPhase("pick");
    }
  }

  // 사진 고르는 단계에서만 받는다 — 확인 화면에서 실수로 붙여넣어도 다시 읽지 않게.
  function acceptFile(file: File | undefined) {
    if (!file || phase !== "pick" || courses === null) return;
    if (!file.type.startsWith("image/")) {
      setError("시간표 이미지를 올려주세요.");
      return;
    }
    handlePicked(file);
  }

  useEffect(() => {
    acceptFileRef.current = acceptFile;
  });

  // 캡처해서 복사한 시간표를 바로 붙여넣기(Ctrl+V).
  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      const file = Array.from(event.clipboardData?.items ?? [])
        .find((item) => item.kind === "file" && item.type.startsWith("image/"))
        ?.getAsFile();
      if (file) acceptFileRef.current(file);
    }
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  function patchRow(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function handleSave() {
    const active = rows.filter((row) => row.target !== SKIP);
    if (active.length === 0) {
      setError("저장할 과목이 없어요. 과목을 하나 이상 골라주세요.");
      return;
    }
    const existingTargets = active.filter((row) => row.target !== NEW_COURSE).map((row) => row.target);
    if (new Set(existingTargets).size !== existingTargets.length) {
      setError("같은 과목을 두 번 골랐어요. 하나는 다른 과목이나 '건너뛰기'로 바꿔주세요.");
      return;
    }
    if (active.some((row) => row.meetings.length === 0)) {
      setError("수업 시간이 비어 있는 과목이 있어요. 시간을 넣거나 '건너뛰기'로 바꿔주세요.");
      return;
    }
    if (active.some((row) => row.target === NEW_COURSE && !row.newName.trim())) {
      setError("새 과목 이름을 입력해주세요.");
      return;
    }

    setPhase("saving");
    setError(null);
    const supabase = createClient();
    let saved = 0;
    try {
      const semester = await loadSemester(supabase);
      for (const row of active) {
        const course =
          row.target === NEW_COURSE
            ? await createNamedCourse(supabase, row.newName)
            : (courses ?? []).find((item) => item.id === row.target)!;
        await replaceCourseMeetings(supabase, course.id, row.meetings);
        // 학기 기간이 있어야 캘린더에 매주 수업 일정을 만들 수 있다(과목 화면에서 수업 시간을 바꿀 때와 같은 방식).
        if (semester) {
          await regenerateClassBlocksForCourse(supabase, {
            courseId: course.id,
            courseName: course.name,
            meetings: row.meetings,
            semester,
          });
        }
        saved += 1;
      }
      setResult({ saved, hasSemester: semester !== null });
      setPhase("done");
    } catch (err) {
      // 중간에 실패하면 이미 저장된 과목은 그대로 두고, 몇 개까지 됐는지 알려준다.
      setError(
        `${saved > 0 ? `${saved}개 과목까지 저장했어요. ` : ""}${err instanceof Error ? err.message : "저장하지 못했어요."}`
      );
      setPhase("review");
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
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">시간표로 과목 채우기</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
            {error}
          </p>
        )}

        {(phase === "pick" || phase === "reading") && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">시간표 캡처 한 장으로 과목별 수업 시간을 채워요</p>
            {/* 빠른 추가 사진 입력과 같은 모양 — 점선 상자 전체가 버튼이고, 끌어다 놓거나 붙여넣어도 된다. */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragEnter={(event) => {
                event.preventDefault();
                dragDepthRef.current += 1;
                setIsDraggingOver(true);
              }}
              // 브라우저 기본 동작은 "드롭 불가"라 여기서 막아야 실제로 놓을 수 있다.
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                event.preventDefault();
                dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                if (dragDepthRef.current === 0) setIsDraggingOver(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                dragDepthRef.current = 0;
                setIsDraggingOver(false);
                acceptFile(event.dataTransfer.files[0]);
              }}
              disabled={phase === "reading" || courses === null}
              className={`flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-10 disabled:opacity-60 ${
                isDraggingOver
                  ? "border-sky-400 bg-sky-50/50 dark:bg-sky-500/10"
                  : "border-slate-200 dark:border-slate-700"
              }`}
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
                <CameraIcon className="h-6 w-6" />
              </span>
              <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                {phase === "reading" ? "시간표 읽는 중..." : "시간표 사진 추가하기"}
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">여기로 드래그하거나 붙여넣기(Ctrl+V)</span>
            </button>
          </div>
        )}

        {(phase === "review" || phase === "saving") && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              과목마다 넣을 곳을 확인해 주세요
            </p>
            {rows.map((row) => {
              const target = (courses ?? []).find((course) => course.id === row.target);
              return (
                <div
                  key={row.key}
                  className={`rounded-xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 ${
                    row.target === SKIP ? "opacity-50" : ""
                  }`}
                >
                  <p className="text-xs text-slate-400 dark:text-slate-500">시간표에서 읽은 과목</p>
                  <p className="text-base font-bold text-slate-900 dark:text-slate-50">{row.readName}</p>

                  <select
                    value={row.target}
                    onChange={(event) => patchRow(row.key, { target: event.target.value })}
                    disabled={phase === "saving"}
                    aria-label={`${row.readName} 넣을 곳`}
                    className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50"
                  >
                    <option value={NEW_COURSE}>새 과목 만들기</option>
                    {(courses ?? []).map((course) => (
                      <option key={course.id} value={course.id}>
                        기존 과목에 채우기: {course.name}
                      </option>
                    ))}
                    <option value={SKIP}>건너뛰기</option>
                  </select>

                  {row.target === NEW_COURSE && (
                    <input
                      value={row.newName}
                      onChange={(event) => patchRow(row.key, { newName: event.target.value })}
                      disabled={phase === "saving"}
                      aria-label="새 과목 이름"
                      placeholder="새 과목 이름"
                      className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50"
                    />
                  )}

                  {row.target !== SKIP && (
                    <>
                      <div className="mt-3">
                        <ClassMeetingsField
                          meetings={row.meetings}
                          onChange={(next) => patchRow(row.key, { meetings: next })}
                        />
                      </div>
                      {target && target.meetings.length > 0 && (
                        <div className="mt-2 flex items-start justify-between gap-2">
                          <p className="text-xs text-amber-700 dark:text-amber-300">
                            지금 수업 시간({formatMeetings(target.meetings)})이 위 시간으로 바뀌어요
                          </p>
                          {/* 기존 수업 시간을 지키고 싶을 때 — 이 과목만 "건너뛰기"로 돌린다. */}
                          <button
                            type="button"
                            onClick={() => patchRow(row.key, { target: SKIP })}
                            disabled={phase === "saving"}
                            className="shrink-0 rounded-lg border border-amber-200 px-2 py-1 text-xs font-semibold text-amber-700 dark:border-amber-500/40 dark:text-amber-300"
                          >
                            바꾸지 않기
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleSave}
              disabled={phase === "saving"}
              className="mt-2 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {phase === "saving" ? "저장하는 중..." : "저장하기"}
            </button>
            <button
              type="button"
              onClick={() => {
                setRows([]);
                setPhase("pick");
              }}
              disabled={phase === "saving"}
              className="text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              다른 사진으로 다시 하기
            </button>
          </div>
        )}

        {phase === "done" && result && (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {result.saved}개 과목에 수업 시간을 넣었어요.
              {result.hasSemester
                ? " 캘린더에 매주 수업 일정도 만들었어요."
                : " 학기 기간을 정하면 캘린더에 매주 수업 일정이 생겨요."}
            </div>
            <button
              type="button"
              onClick={() => router.push(SEMESTER_ROUTE)}
              className="rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
            >
              학기 탭으로
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          handlePicked(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
