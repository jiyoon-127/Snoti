"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// 설정 › 계정의 "계정 삭제" — 누르면 경고문을 먼저 보여주고, "삭제하기"를 눌러야 지운다.
// 지우고 나면 이 기기의 로그인 정보도 지우고 로그인 화면으로 보낸다.
export function AccountDeleteField() {
  const router = useRouter();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);
    try {
      const response = await fetch("/api/account/delete", { method: "POST" });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "계정을 삭제하지 못했어요.");
      }
      // 계정은 이미 서버에서 지워졌으니, 이 기기에 남은 로그인 정보만 지운다(서버에 다시 묻지 않음).
      await createClient().auth.signOut({ scope: "local" }).catch(() => {});
      router.push("/login");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "계정을 삭제하지 못했어요.");
      setIsDeleting(false);
    }
  }

  if (!isConfirming) {
    return (
      <button
        type="button"
        onClick={() => setIsConfirming(true)}
        className="py-2 text-sm font-semibold text-rose-600 dark:text-rose-400"
      >
        계정 삭제
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-500/30 dark:bg-rose-500/10">
      <p className="text-base font-bold text-rose-700 dark:text-rose-300">정말 삭제할까요?</p>
      <p className="mt-2 text-sm text-rose-700 dark:text-rose-300">
        계정을 삭제하면 과목·과제·일정·공부 기록 등 모든 데이터가 지워지고 되돌릴 수 없어요. Google 캘린더 연결도
        끊기고, Google 캘린더의 &apos;Snoti&apos; 캘린더도 삭제돼요.
      </p>
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setIsConfirming(false)}
          disabled={isDeleting}
          className="flex-1 rounded-xl border border-slate-200 bg-white py-3 text-base font-bold text-slate-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          취소
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={isDeleting}
          className="flex-1 rounded-xl bg-rose-600 py-3 text-base font-bold text-white disabled:opacity-60"
        >
          {isDeleting ? "삭제 중..." : "삭제하기"}
        </button>
      </div>
    </div>
  );
}
