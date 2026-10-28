"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportClientError } from "@/lib/errorReporting";

// 메인 화면들 중 하나가 그리다가 터지면(버그) 흰 화면 대신 이 안내를 보여주고, 오류를 기록한다.
// Next.js 16의 error.js 규칙 — retry()는 그 화면을 다시 불러와서 그려본다.
export default function MainError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    reportClientError("page", error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-20 text-center">
      <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">화면을 불러오다 문제가 생겼어요</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        오류 내용은 팀에 자동으로 전달됐어요. 다시 시도해보고, 계속 안 되면 홈으로 가주세요.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-xl bg-sky-500 px-5 py-3 text-sm font-bold text-white"
        >
          다시 시도
        </button>
        <Link
          href="/home"
          className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
        >
          홈으로
        </Link>
      </div>
    </div>
  );
}
