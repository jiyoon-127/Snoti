"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon } from "@/components/ui/icons";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";

// 브라우저 표준에 아직 없는 Web Speech API 최소 타입 (iOS Safari 등 미지원 브라우저 대비 폴백 포함)
type SpeechRecognitionResultEvent = {
  results: { [index: number]: { [index: number]: { transcript: string } } };
};

type SpeechRecognitionInstance = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type Status = "idle" | "listening" | "analyzing" | "unsupported" | "error";

export function VoiceInputPanel({
  onCaptured,
}: {
  onCaptured: (task: AnalyzedQuickTask, meta: { source: "voice"; transcript: string }) => void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [transcript, setTranscript] = useState("");
  const [fallbackText, setFallbackText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    // 서버는 브라우저의 음성 인식 지원 여부를 알 수 없어, 마운트 후 클라이언트에서만 판단한다
    // (SSR과의 하이드레이션 불일치를 피하려는 의도적인 패턴 — home/page.tsx의 인사말 계산과 동일).
    if (!getSpeechRecognitionConstructor()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus("unsupported");
    }
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  async function analyzeText(text: string) {
    setStatus("analyzing");
    setErrorMessage(null);
    try {
      const response = await fetch("/api/quickadd/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error ?? "분석에 실패했어요.");
      }
      onCaptured(body as AnalyzedQuickTask, { source: "voice", transcript: text });
    } catch (error) {
      setStatus((current) => (current === "unsupported" ? current : "error"));
      setErrorMessage(error instanceof Error ? error.message : "분석 중 오류가 발생했어요.");
    }
  }

  function startListening() {
    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) {
      setStatus("unsupported");
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = "ko-KR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const text = event.results[0][0].transcript;
      setTranscript(text);
      analyzeText(text);
    };
    recognition.onerror = () => {
      setStatus("error");
      setErrorMessage("음성 인식 중 문제가 생겼어요. 다시 시도해주세요.");
    };
    recognition.onend = () => {
      setStatus((current) => (current === "listening" ? "idle" : current));
    };

    recognitionRef.current = recognition;
    setErrorMessage(null);
    setStatus("listening");
    recognition.start();
  }

  if (status === "unsupported") {
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          이 브라우저에서는 음성 인식이 지원되지 않아요. 텍스트로 입력해주세요.
        </div>
        <textarea
          value={fallbackText}
          onChange={(event) => setFallbackText(event.target.value)}
          placeholder="예: 심리학 발표 준비, 이번 주 금요일까지, 2시간 정도"
          rows={3}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
        {errorMessage && <p className="text-sm text-rose-600 dark:text-rose-400">{errorMessage}</p>}
        <button
          type="button"
          disabled={!fallbackText.trim()}
          onClick={() => analyzeText(fallbackText.trim())}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500"
        >
          분석하기
        </button>
      </div>
    );
  }

  if (status === "idle" || status === "error") {
    return (
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={startListening}
          className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-10"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
            <MicIcon className="h-6 w-6" />
          </span>
          <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
            탭하여 녹음 시작
          </span>
        </button>
        {errorMessage && <p className="text-sm text-rose-600 dark:text-rose-400">{errorMessage}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <span
            className={
              status === "listening"
                ? "h-2 w-2 animate-pulse rounded-full bg-rose-500"
                : "h-2 w-2 rounded-full bg-emerald-500"
            }
          />
          {status === "listening" ? "듣고 있어요" : "분석 중이에요"}
        </span>
        {status === "listening" && (
          <span className="flex items-end gap-0.5">
            <span className="h-2 w-1 animate-pulse rounded-full bg-sky-300 dark:bg-sky-500/25 [animation-delay:0ms]" />
            <span className="h-3 w-1 animate-pulse rounded-full bg-sky-400 [animation-delay:100ms]" />
            <span className="h-4 w-1 animate-pulse rounded-full bg-sky-500 [animation-delay:200ms]" />
            <span className="h-2 w-1 animate-pulse rounded-full bg-sky-300 dark:bg-sky-500/25 [animation-delay:300ms]" />
          </span>
        )}
      </div>
      <p className="mt-3 text-base leading-7 text-slate-900 dark:text-slate-50">
        {status === "listening" ? "말씀해주세요..." : `"${transcript}"`}
      </p>
    </div>
  );
}
