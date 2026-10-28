"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadAssignmentToConfirmDone } from "@/lib/supabase/assignmentPlacement";
import { setAssignmentCompleted } from "@/lib/supabase/courses";

// 집중 모드 완료 화면 — 방금 끝낸 게 그 과제의 마지막 공부 일정이면 "과제도 끝났나요?"라고 묻는다.
// 과제가 예상보다 오래 걸려 공부 일정은 다 썼는데 과제가 남았을 때 바로 시간을 더 잡을 수 있게 하고,
// 끝났으면 과제 완료 표시도 자연스럽게 하게 한다.
export function AssignmentDoneCheck({ blockId }: { blockId: string }) {
  const router = useRouter();
  const [assignment, setAssignment] = useState<{ id: string; title: string; courseName: string } | null>(null);
  const [status, setStatus] = useState<"asking" | "saving" | "done">("asking");

  useEffect(() => {
    let cancelled = false;
    loadAssignmentToConfirmDone(createClient(), blockId)
      .then((result) => {
        if (!cancelled) setAssignment(result);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [blockId]);

  async function handleDone() {
    if (!assignment) return;
    setStatus("saving");
    try {
      await setAssignmentCompleted(createClient(), assignment.id, true);
      setStatus("done");
    } catch {
      setStatus("asking");
    }
  }

  if (!assignment) return null;

  if (status === "done") {
    return (
      <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
        과제를 완료로 표시했어요 🎉
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-sky-200 p-4 dark:border-sky-500/30">
      <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
        [{assignment.courseName}] {assignment.title}의 공부 일정을 다 했어요. 과제도 끝났나요?
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => router.push(`/assignments/${assignment.id}/place`)}
          disabled={status === "saving"}
          className="flex-1 rounded-lg bg-slate-100 py-2.5 text-sm font-bold text-slate-600 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
        >
          시간 더 필요해요
        </button>
        <button
          type="button"
          onClick={handleDone}
          disabled={status === "saving"}
          className="flex-1 rounded-lg bg-sky-500 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {status === "saving" ? "저장 중..." : "과제 완료"}
        </button>
      </div>
    </div>
  );
}
