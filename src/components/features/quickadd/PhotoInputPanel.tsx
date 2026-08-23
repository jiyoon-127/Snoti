"use client";

import { useRef, useState } from "react";
import { CameraIcon } from "@/components/ui/icons";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("파일을 읽지 못했어요."));
        return;
      }
      resolve(result.split(",")[1] ?? "");
    };
    reader.onerror = () => reject(new Error("파일을 읽지 못했어요."));
    reader.readAsDataURL(file);
  });
}

export function PhotoInputPanel({
  onCaptured,
}: {
  onCaptured: (task: AnalyzedQuickTask, meta: { source: "photo" }) => void;
}) {
  const [status, setStatus] = useState<"idle" | "analyzing">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFilePicked(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setErrorMessage("이미지가 너무 커요. (최대 20MB)");
      return;
    }

    setStatus("analyzing");
    setErrorMessage(null);
    try {
      const base64 = await readFileAsBase64(file);
      const response = await fetch("/api/quickadd/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64, mediaType: file.type || "image/jpeg" }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error ?? "분석에 실패했어요.");
      }
      onCaptured(body as AnalyzedQuickTask, { source: "photo" });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "분석 중 오류가 발생했어요.");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={status === "analyzing"}
        className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-10 disabled:opacity-60"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
          <CameraIcon className="h-6 w-6" />
        </span>
        <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          {status === "analyzing" ? "분석 중..." : "사진으로 인식하기"}
        </span>
      </button>
      {errorMessage && <p className="text-sm text-rose-600 dark:text-rose-400">{errorMessage}</p>}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => handleFilePicked(event.target.files)}
      />
    </div>
  );
}
