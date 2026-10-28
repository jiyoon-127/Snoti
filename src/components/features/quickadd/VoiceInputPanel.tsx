"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon } from "@/components/ui/icons";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";

// 음성 입력 — 마이크로 녹음한 파일을 그대로 /api/quickadd/analyze에 보내고, Gemini가 사용자의
// 과목 목록을 힌트로 받아서 받아쓰기+분석을 한 번에 한다.
// 예전엔 브라우저 내장 음성 인식(Web Speech API)으로 먼저 글자로 바꿨는데, 일상 대화용이라
// "신호및시스템" 같은 전공 과목명을 못 알아듣고 단어 힌트를 줄 방법도 없어서 바꿨다.
// 덤으로 Web Speech가 없던 iOS Safari 등에서도 녹음(MediaRecorder)은 돼서 음성 입력이 된다.
const MAX_RECORDING_MS = 30 * 1000;
// 말을 하다가 이만큼 조용하면 "다 말했다"고 보고 녹음을 알아서 끝낸다(버튼을 또 누르지 않아도 되게).
const SILENCE_TO_STOP_MS = 2000;
// 녹음을 시작하고 이만큼 지나도 말소리가 한 번도 안 들리면, 빈 녹음을 AI에 보내지 않고 멈춘다.
const NO_SPEECH_TIMEOUT_MS = 7000;
const VOLUME_CHECK_INTERVAL_MS = 100;
// 마이크 소리 크기(RMS, 0~1)가 이 값을 넘으면 "말하는 중"으로 본다 — 조용한 방의 잡음은 보통
// 0.005 안팎, 말소리는 0.03 이상이라 그 사이로 잡았다.
const SPEECH_VOLUME_THRESHOLD = 0.02;
// 브라우저마다 녹음할 수 있는 형식이 달라서(크롬=webm, 사파리=mp4) 되는 것 중 앞에서부터 고른다.
const PREFERRED_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

function canRecord(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function pickMimeType(): string | undefined {
  return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

// "data:audio/webm;base64,AAAA..."에서 앞부분을 떼고 base64 본문만 남긴다.
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("녹음 파일을 읽지 못했어요."));
    reader.readAsDataURL(blob);
  });
}

function formatSeconds(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `0:${String(seconds).padStart(2, "0")}`;
}

type Status = "idle" | "recording" | "analyzing" | "unsupported" | "error";

export function VoiceInputPanel({
  onCaptured,
}: {
  onCaptured: (task: AnalyzedQuickTask, meta: { source: "voice"; transcript: string }) => void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [fallbackText, setFallbackText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timersRef = useRef<{
    tick?: ReturnType<typeof setInterval>;
    limit?: ReturnType<typeof setTimeout>;
    volume?: ReturnType<typeof setInterval>;
  }>({});
  const audioContextRef = useRef<AudioContext | null>(null);

  function releaseMicrophone() {
    clearInterval(timersRef.current.tick);
    clearTimeout(timersRef.current.limit);
    clearInterval(timersRef.current.volume);
    audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  // 마이크 소리 크기를 0.1초마다 재서, 말한 뒤 2초 조용하면 녹음을 끝낸다. 처음 7초 동안 말소리가
  // 전혀 없으면 onNoSpeech로 알린다. 소리 크기를 못 재는 브라우저면 그냥 버튼·30초 제한으로만 끝난다.
  function watchForSilence(stream: MediaStream, onSilence: () => void, onNoSpeech: () => void) {
    let analyser: AnalyserNode;
    try {
      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      audioContext.createMediaStreamSource(stream).connect(analyser);
    } catch {
      return;
    }

    const samples = new Float32Array(analyser.fftSize);
    const startedAt = Date.now();
    let hasSpoken = false;
    let lastSpeechAt = startedAt;

    timersRef.current.volume = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sumOfSquares = 0;
      for (const sample of samples) sumOfSquares += sample * sample;
      const volume = Math.sqrt(sumOfSquares / samples.length);
      const now = Date.now();

      if (volume > SPEECH_VOLUME_THRESHOLD) {
        hasSpoken = true;
        lastSpeechAt = now;
      } else if (hasSpoken && now - lastSpeechAt >= SILENCE_TO_STOP_MS) {
        clearInterval(timersRef.current.volume);
        onSilence();
      } else if (!hasSpoken && now - startedAt >= NO_SPEECH_TIMEOUT_MS) {
        clearInterval(timersRef.current.volume);
        onNoSpeech();
      }
    }, VOLUME_CHECK_INTERVAL_MS);
  }

  useEffect(() => {
    // 서버는 브라우저의 녹음 지원 여부를 알 수 없어, 마운트 후 클라이언트에서만 판단한다
    // (SSR과의 하이드레이션 불일치를 피하려는 의도적인 패턴 — home/page.tsx의 인사말 계산과 동일).
    if (!canRecord()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus("unsupported");
    }
    return () => {
      // 녹음 도중 화면을 떠나면 결과는 버리고 마이크만 끈다.
      if (recorderRef.current) recorderRef.current.onstop = null;
      recorderRef.current?.stop();
      releaseMicrophone();
    };
  }, []);

  async function analyze(payload: { text: string } | { audio: { base64: string; mediaType: string } }) {
    setStatus("analyzing");
    setErrorMessage(null);
    try {
      const response = await fetch("/api/quickadd/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error ?? "분석에 실패했어요.");
      }
      const task = body as AnalyzedQuickTask;
      onCaptured(task, { source: "voice", transcript: "text" in payload ? payload.text : task.transcript ?? "" });
    } catch (error) {
      setStatus((current) => (current === "unsupported" ? current : "error"));
      setErrorMessage(error instanceof Error ? error.message : "분석 중 오류가 발생했어요.");
    }
  }

  async function startRecording() {
    if (!canRecord()) {
      setStatus("unsupported");
      return;
    }
    setErrorMessage(null);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setStatus("error");
      setErrorMessage("마이크를 쓸 수 없어요. 브라우저 설정에서 마이크 권한을 허용해주세요.");
      return;
    }

    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    let heardNoSpeech = false;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = async () => {
      releaseMicrophone();
      recorderRef.current = null;
      if (heardNoSpeech) {
        setStatus("error");
        setErrorMessage("말소리가 들리지 않았어요. 마이크 가까이에서 다시 말씀해주세요.");
        return;
      }
      // Gemini에는 "audio/webm;codecs=opus"의 ;codecs 앞부분만 보낸다.
      const mediaType = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
      const blob = new Blob(chunks, { type: mediaType });
      if (blob.size === 0) {
        setStatus("error");
        setErrorMessage("녹음된 소리가 없어요. 다시 시도해주세요.");
        return;
      }
      try {
        await analyze({ audio: { base64: await blobToBase64(blob), mediaType } });
      } catch (error) {
        setStatus("error");
        setErrorMessage(error instanceof Error ? error.message : "녹음을 보내지 못했어요.");
      }
    };

    streamRef.current = stream;
    recorderRef.current = recorder;
    recorder.start();
    setElapsedMs(0);
    setStatus("recording");

    const startedAt = Date.now();
    timersRef.current.tick = setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    timersRef.current.limit = setTimeout(() => recorder.stop(), MAX_RECORDING_MS);
    watchForSilence(
      stream,
      () => {
        if (recorder.state === "recording") recorder.stop();
      },
      () => {
        heardNoSpeech = true;
        if (recorder.state === "recording") recorder.stop();
      }
    );
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
  }

  if (status === "unsupported") {
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          이 브라우저에서는 녹음이 지원되지 않아요. 텍스트로 입력해주세요.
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
          onClick={() => analyze({ text: fallbackText.trim() })}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500"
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
          onClick={startRecording}
          className="flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-10"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
            <MicIcon className="h-6 w-6" />
          </span>
          <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">탭하여 녹음 시작</span>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            예: &ldquo;신호및시스템 과제 다음 주 금요일까지, 3시간 정도&rdquo;
          </span>
        </button>
        {errorMessage && <p className="text-sm text-rose-600 dark:text-rose-400">{errorMessage}</p>}
      </div>
    );
  }

  if (status === "recording") {
    return (
      <button
        type="button"
        onClick={stopRecording}
        className="flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50 py-10 dark:border-rose-500/30 dark:bg-rose-500/10"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500 text-white">
          <span className="h-5 w-5 rounded-sm bg-white" />
        </span>
        <span className="flex items-center gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
          <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
          듣고 있어요 {formatSeconds(elapsedMs)} / {formatSeconds(MAX_RECORDING_MS)}
        </span>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          다 말하고 잠깐 멈추면 알아서 끝나요 (눌러서 바로 끝내도 돼요)
        </span>
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-4">
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
        듣고 정리하는 중이에요...
      </span>
    </div>
  );
}
