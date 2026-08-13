"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MethodTabs, type QuickAddMethod } from "@/components/features/quickadd/MethodTabs";
import { VoiceInputPanel } from "@/components/features/quickadd/VoiceInputPanel";
import { PhotoInputPanel } from "@/components/features/quickadd/PhotoInputPanel";
import { ManualInputPanel } from "@/components/features/quickadd/ManualInputPanel";
import { ParsedFieldsCard } from "@/components/features/quickadd/ParsedFieldsCard";
import { DurationChips, type DurationValue } from "@/components/features/quickadd/DurationChips";
import { SplitTimelineCard } from "@/components/features/quickadd/SplitTimelineCard";
import type { ParsedRequest } from "@/components/features/quickadd/quickAddMocks";
import { XIcon } from "@/components/ui/icons";

// `/ai` — 빠른 입력 (ui_designs/10_voice_input.png, 11_split.png)
const HOME_ROUTE = "/home";
const REGENERATE_DELAY_MS = 900;

export default function QuickAddPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<"capture" | "result">("capture");
  const [activeMethod, setActiveMethod] = useState<QuickAddMethod>("voice");
  const [parsedRequest, setParsedRequest] = useState<ParsedRequest | null>(null);
  const [duration, setDuration] = useState<DurationValue>(2);
  const [isRegenerating, setIsRegenerating] = useState(false);

  function handleChangeMethod(method: QuickAddMethod) {
    setActiveMethod(method);
    setParsedRequest(null);
  }

  function handleRegenerate() {
    setIsRegenerating(true);
    setTimeout(() => {
      setIsRegenerating(false);
      setPhase("capture");
    }, REGENERATE_DELAY_MS);
  }

  if (phase === "result" && parsedRequest) {
    const durationLabel = duration === "custom" ? "직접" : `${duration}h`;
    return (
      <div className="flex flex-1 flex-col">
        <div className="px-6 pt-6">
          <h1 className="text-2xl font-bold text-slate-900">AI 배치 결과</h1>
          <p className="mt-1 text-sm text-slate-500">
            {parsedRequest.title} · {durationLabel} → {parsedRequest.sessions.length}회
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          <SplitTimelineCard sessions={parsedRequest.sessions} />

          <p className="mt-6 text-sm font-semibold text-slate-500">배치 이유</p>
          <div className="mt-3 flex flex-col gap-3">
            {parsedRequest.reasons.map((reason) => (
              <div
                key={reason.tag}
                className="flex items-center gap-3 rounded-2xl border border-slate-100 p-4"
              >
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${reason.toneClass}`}
                >
                  {reason.tag}
                </span>
                <span className="text-sm text-slate-700">{reason.description}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 px-6 pb-8 pt-4">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            className="rounded-2xl bg-slate-100 px-6 py-4 text-base font-bold text-slate-500 disabled:opacity-60"
          >
            {isRegenerating ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={() => router.push(HOME_ROUTE)}
            disabled={isRegenerating}
            className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            이대로 확정
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="닫기"
          className="text-slate-400"
        >
          <XIcon className="h-5 w-5" />
        </button>
        <h1 className="text-xl font-bold text-slate-900">일정 추가</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <MethodTabs value={activeMethod} onChange={handleChangeMethod} />

        <div className="mt-4 flex flex-col gap-4">
          {!parsedRequest && activeMethod === "voice" && (
            <VoiceInputPanel onCaptured={setParsedRequest} />
          )}
          {!parsedRequest && activeMethod === "photo" && (
            <PhotoInputPanel onCaptured={setParsedRequest} />
          )}
          {!parsedRequest && activeMethod === "manual" && (
            <ManualInputPanel onSubmit={setParsedRequest} />
          )}

          {parsedRequest && activeMethod === "voice" && (
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                인식 완료
              </span>
              <p className="mt-3 text-base leading-7 text-slate-900">
                &quot;{parsedRequest.transcript}&quot;
              </p>
            </div>
          )}

          {parsedRequest && (
            <>
              <ParsedFieldsCard request={parsedRequest} />
              <DurationChips value={duration} onChange={setDuration} />
              <button
                type="button"
                onClick={() => setPhase("result")}
                className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
              >
                AI 배치 결과 보기 →
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
