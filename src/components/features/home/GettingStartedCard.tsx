"use client";

import { useState } from "react";
import Link from "next/link";
import { CALENDAR_CONNECT_ROUTE } from "@/lib/routes";

// 처음 가입한 사람에게 홈 맨 위에서 "다음에 뭘 하면 되는지" 순서대로 짚어주는 카드.
// 학기 기간·과목이 없으면 AI가 일정을 짤 재료가 없어서 홈이 텅 비어 보이기 때문에 만들었다.
// 학기·과목이 둘 다 등록되면 홈에서 아예 안 그린다(home/page.tsx). 수면 시간은 선택이라
// 체크만 보여주고 카드를 계속 띄우는 조건엔 넣지 않았다.
// X로 닫으면 이 브라우저에서는 다시 안 띄운다(localStorage — 막혀 있는 환경이면 그냥 매번 보인다).
const DISMISSED_KEY = "snoti:getting-started-dismissed";

// choices가 있으면(과목 추가) 줄 전체가 링크가 아니라, 아래에 고를 수 있는 방법 버튼들을 보여준다.
type Step = {
  label: string;
  description: string;
  href: string;
  done: boolean;
  optional?: boolean;
  choices?: { label: string; href: string }[];
};

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function GettingStartedCard({
  hasSemester,
  hasCourses,
  hasSleep,
}: {
  hasSemester: boolean;
  hasCourses: boolean;
  hasSleep: boolean;
}) {
  const [isDismissed, setIsDismissed] = useState(readDismissed);

  if (isDismissed) return null;

  const steps: Step[] = [
    {
      label: "학기 기간 정하기",
      description: "개강일·종강일과 공부 선호를 알려주세요",
      href: "/semester/setup",
      done: hasSemester,
    },
    {
      // 강의계획서만 안내하면 더 쉬운 길(KLMS 연결, 시간표 사진)을 모른 채 막힌다 — 셋 중 편한 걸 고르게 한다.
      label: "과목 추가하기",
      description: "편한 방법 하나만 골라요",
      href: "/semester/upload",
      done: hasCourses,
      choices: [
        { label: "KLMS 연결", href: `${CALENDAR_CONNECT_ROUTE}#calendar-import` },
        { label: "시간표 사진", href: "/semester/timetable" },
        { label: "강의계획서", href: "/semester/upload" },
      ],
    },
    {
      label: "수면 시간 알려주기",
      description: "자는 시간엔 공부 일정을 넣지 않아요",
      href: "/settings#sleep",
      done: hasSleep,
      optional: true,
    },
  ];
  const nextStepIndex = steps.findIndex((step) => !step.done);

  function handleDismiss() {
    setIsDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // 저장이 막혀 있으면 이번 화면에서만 닫힌다.
    }
  }

  return (
    <section className="rounded-2xl border border-sky-100 bg-sky-50/60 p-4 dark:border-sky-500/20 dark:bg-sky-500/10">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">Snoti 시작하기</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            아래 순서대로 하면 AI가 공부 일정을 짜드려요
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="시작하기 안내 닫기"
          className="-mr-1 -mt-1 rounded-full px-2 py-1 text-lg leading-none text-slate-400 dark:text-slate-500"
        >
          ×
        </button>
      </div>

      <ol className="mt-3 flex flex-col gap-2">
        {steps.map((step, index) => {
          const isNext = index === nextStepIndex;
          if (step.choices && !step.done) {
            return (
              <li
                key={step.href}
                className={`rounded-xl px-3 py-2.5 ${isNext ? "bg-white shadow-sm dark:bg-slate-900" : ""}`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isNext ? "bg-sky-500 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 dark:text-slate-50">{step.label}</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{step.description}</span>
                  </span>
                </div>
                <div className="mt-2 flex gap-2 pl-9">
                  {step.choices.map((choice) => (
                    <Link
                      key={choice.href}
                      href={choice.href}
                      className="flex-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-center text-xs font-semibold text-sky-700 dark:border-sky-500/30 dark:bg-slate-900 dark:text-sky-300"
                    >
                      {choice.label}
                    </Link>
                  ))}
                </div>
              </li>
            );
          }
          return (
            <li key={step.href}>
              <Link
                href={step.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${
                  isNext ? "bg-white shadow-sm dark:bg-slate-900" : ""
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    step.done
                      ? "bg-emerald-500 text-white"
                      : isNext
                        ? "bg-sky-500 text-white"
                        : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                  }`}
                >
                  {step.done ? "✓" : index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-sm font-semibold ${
                      step.done ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-900 dark:text-slate-50"
                    }`}
                  >
                    {step.label}
                    {step.optional && <span className="ml-1 text-xs font-normal text-slate-400">(선택)</span>}
                  </span>
                  {!step.done && (
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{step.description}</span>
                  )}
                </span>
                {isNext && <span className="text-xs font-bold text-sky-600 dark:text-sky-400">시작 →</span>}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
