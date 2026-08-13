"use client";

import { useState } from "react";
import { MicIcon } from "@/components/ui/icons";
import { VOICE_EXAMPLE, type ParsedRequest } from "@/components/features/quickadd/quickAddMocks";

const LISTEN_DURATION_MS = 1500;

export function VoiceInputPanel({
  onCaptured,
}: {
  onCaptured: (request: ParsedRequest) => void;
}) {
  const [status, setStatus] = useState<"idle" | "listening" | "done">("idle");

  function startListening() {
    setStatus("listening");
    setTimeout(() => {
      setStatus("done");
      onCaptured(VOICE_EXAMPLE);
    }, LISTEN_DURATION_MS);
  }

  if (status === "idle") {
    return (
      <button
        type="button"
        onClick={startListening}
        className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 py-10"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
          <MicIcon className="h-6 w-6" />
        </span>
        <span className="text-sm font-semibold text-slate-500">
          탭하여 녹음 시작
        </span>
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <span
            className={
              status === "listening"
                ? "h-2 w-2 animate-pulse rounded-full bg-rose-500"
                : "h-2 w-2 rounded-full bg-emerald-500"
            }
          />
          {status === "listening" ? "듣고 있어요" : "인식 완료"}
        </span>
        {status === "listening" && (
          <span className="flex items-end gap-0.5">
            <span className="h-2 w-1 animate-pulse rounded-full bg-sky-300 [animation-delay:0ms]" />
            <span className="h-3 w-1 animate-pulse rounded-full bg-sky-400 [animation-delay:100ms]" />
            <span className="h-4 w-1 animate-pulse rounded-full bg-sky-500 [animation-delay:200ms]" />
            <span className="h-2 w-1 animate-pulse rounded-full bg-sky-300 [animation-delay:300ms]" />
          </span>
        )}
      </div>
      <p className="mt-3 text-base leading-7 text-slate-900">
        {status === "listening"
          ? "말씀해주세요..."
          : `"${VOICE_EXAMPLE.transcript}"`}
      </p>
    </div>
  );
}
