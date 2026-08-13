"use client";

import { useRef, useState } from "react";
import { CameraIcon } from "@/components/ui/icons";
import { PHOTO_EXAMPLE, type ParsedRequest } from "@/components/features/quickadd/quickAddMocks";

const ANALYZE_DURATION_MS = 1200;

export function PhotoInputPanel({
  onCaptured,
}: {
  onCaptured: (request: ParsedRequest) => void;
}) {
  const [status, setStatus] = useState<"idle" | "analyzing">("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFilePicked(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setStatus("analyzing");
    setTimeout(() => onCaptured(PHOTO_EXAMPLE), ANALYZE_DURATION_MS);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={status === "analyzing"}
        className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 py-10 disabled:opacity-60"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
          <CameraIcon className="h-6 w-6" />
        </span>
        <span className="text-sm font-semibold text-slate-500">
          {status === "analyzing" ? "분석 중..." : "사진으로 인식하기"}
        </span>
      </button>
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
