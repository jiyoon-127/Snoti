"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMinutesEnglish, formatMinutesKorean } from "@/lib/duration";
import { SparkleIcon, XIcon } from "@/components/ui/icons";

// `/focus/incomplete` — 미완료 처리 (ui_designs/16_incomplete.png)
const DEFAULT_BLOCK_LABEL = "자료구조 프로젝트 · 1차";
const REMAINING_WORK_LABEL = "1시간 30분";
const REMAINING_WORK_TIME_LABEL = "내일 오후 4시";
const HOME_ROUTE = "/home";

const REASONS = [
  "예상보다 어려웠어요",
  "자료가 부족했어요",
  "집중이 잘 안 됐어요",
  "갑작스러운 개인 일정",
];

export default function FocusIncompletePage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string; estimated?: string; actual?: string }>;
}) {
  const router = useRouter();
  const params = use(searchParams);
  const blockLabel = params.block || DEFAULT_BLOCK_LABEL;
  const estimatedMinutes = Number(params.estimated) || 60;
  const actualMinutes = Number(params.actual) || 100;
  const overMinutes = actualMinutes - estimatedMinutes;

  const [reason, setReason] = useState(REASONS[0]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">미완료 처리</h1>
          <p className="mt-1 text-sm text-slate-500">{blockLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="닫기"
          className="text-slate-300"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="grid grid-cols-2 gap-4 rounded-2xl bg-amber-50 p-4">
          <div>
            <p className="text-sm text-amber-600">예상 시간</p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {formatMinutesKorean(estimatedMinutes)}
            </p>
          </div>
          <div>
            <p className="text-sm text-amber-600">진행 시간</p>
            <p className="mt-1 flex items-center gap-1 text-xl font-bold text-slate-900">
              {formatMinutesEnglish(actualMinutes)}
              {overMinutes > 0 && <span className="text-amber-500">↑</span>}
            </p>
          </div>
          {overMinutes > 0 && (
            <p className="col-span-2 text-sm text-amber-600">
              예상보다 {overMinutes}분 더 걸렸어요
            </p>
          )}
        </div>

        <p className="mt-6 text-sm font-semibold text-slate-500">
          왜 다 못 했나요?
        </p>
        <div className="mt-2 flex flex-col gap-2">
          {REASONS.map((option) => {
            const selected = option === reason;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setReason(option)}
                className={
                  selected
                    ? "flex items-center gap-3 rounded-2xl border border-sky-400 bg-sky-50 p-4 text-left"
                    : "flex items-center gap-3 rounded-2xl border border-slate-200 p-4 text-left"
                }
              >
                <span
                  className={
                    selected
                      ? "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-sky-500"
                      : "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-slate-300"
                  }
                >
                  {selected && (
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                  )}
                </span>
                <span className="text-base text-slate-900">{option}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 rounded-2xl bg-sky-50 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600">
            <SparkleIcon className="h-4 w-4" />
            남은 작업 자동 재배치
          </p>
          <p className="mt-1.5 text-sm text-slate-700">
            남은 <span className="font-bold">{REMAINING_WORK_LABEL}</span>을{" "}
            <span className="font-bold">{REMAINING_WORK_TIME_LABEL}</span>에 재배치
          </p>
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          확인하고 재배치
        </button>
      </div>
    </div>
  );
}
