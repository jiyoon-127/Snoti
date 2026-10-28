"use client";

import { useEffect, useRef, useState } from "react";
import { CameraIcon, XIcon } from "@/components/ui/icons";
import { resizeImageFile } from "@/lib/image/resizeImage";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import { reportClientError } from "@/lib/errorReporting";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_PHOTOS = 5;

type AttachedPhoto = { id: string; file: File };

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
  const [photos, setPhotos] = useState<AttachedPhoto[]>([]);
  const [status, setStatus] = useState<"idle" | "analyzing">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  // 사진 한 장 넣을 때마다 바로 분석하지 않고, 일단 목록에 쌓아뒀다가(같은 할 일에 대한 사진을
  // 여러 장 붙여넣거나 끌어다 놓을 수 있게) "분석하기" 버튼을 눌러야 실제로 AI 요청을 보낸다.
  async function addPhotos(newFiles: File[]) {
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setErrorMessage(`사진은 최대 ${MAX_PHOTOS}장까지만 첨부할 수 있어요.`);
      return;
    }

    const overLimit = newFiles.length > remaining;
    const filesToAdd = newFiles.slice(0, remaining);

    const oversized = filesToAdd.find((file) => file.size > MAX_FILE_BYTES);
    if (oversized) {
      setErrorMessage("이미지가 너무 커요. (최대 20MB)");
      return;
    }

    setErrorMessage(overLimit ? `사진은 최대 ${MAX_PHOTOS}장까지만 첨부할 수 있어요.` : null);
    const added = await Promise.all(
      filesToAdd.map(async (file) => ({
        id: crypto.randomUUID(),
        file: file.type.startsWith("image/") ? await resizeImageFile(file) : file,
      }))
    );
    setPhotos((current) => [...current, ...added]);
  }

  function removePhoto(id: string) {
    setPhotos((current) => current.filter((photo) => photo.id !== id));
  }

  async function handleAnalyze() {
    if (photos.length === 0) return;

    setStatus("analyzing");
    setErrorMessage(null);
    try {
      const images = await Promise.all(
        photos.map(async (photo) => ({
          base64: await readFileAsBase64(photo.file),
          mediaType: photo.file.type || "image/jpeg",
        }))
      );
      const response = await fetch("/api/quickadd/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error ?? "분석에 실패했어요.");
      }
      onCaptured(body as AnalyzedQuickTask, { source: "photo" });
    } catch (error) {
      // 오류 문장만 기록한다 — 사진은 개인정보라 넘기지 않는다.
      reportClientError("photo", error);
      setErrorMessage(error instanceof Error ? error.message : "분석 중 오류가 발생했어요.");
    } finally {
      setStatus("idle");
    }
  }

  function handleDragEnter(event: React.DragEvent) {
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingOver(true);
  }

  function handleDragOver(event: React.DragEvent) {
    event.preventDefault();
  }

  function handleDragLeave(event: React.DragEvent) {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingOver(false);
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    if (status === "analyzing") return;
    addPhotos(Array.from(event.dataTransfer.files));
  }

  // 화면 캡처처럼 클립보드에 복사해온 이미지도 이 패널이 열려 있는 동안엔 바로 붙여넣을 수 있게.
  // 여러 번 붙여넣으면(예: 페이지별로 따로 캡처) 그때마다 목록에 하나씩 추가된다.
  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      if (status === "analyzing") return;
      const items = event.clipboardData?.items;
      if (!items) return;
      const pastedFiles = Array.from(items)
        .filter((item) => item.kind === "file")
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (pastedFiles.length > 0) {
        addPhotos(pastedFiles);
      }
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, photos.length]);

  const canAnalyze = photos.length > 0 && status === "idle";

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        disabled={status === "analyzing"}
        className={
          isDraggingOver
            ? "flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-sky-400 bg-sky-50/50 dark:bg-sky-500/10 py-10 disabled:opacity-60"
            : "flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-10 disabled:opacity-60"
        }
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sky-500 text-white">
          <CameraIcon className="h-6 w-6" />
        </span>
        <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          사진 추가하기
        </span>
        <span className="text-xs text-slate-400 dark:text-slate-500">
          여기로 드래그하거나 붙여넣기(Ctrl+V) · 여러 장 가능
        </span>
      </button>

      {photos.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            첨부된 사진 {photos.length}장
          </p>
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5"
            >
              <span className="truncate text-sm text-slate-700 dark:text-slate-200">
                {photo.file.name}
              </span>
              <button
                type="button"
                onClick={() => removePhoto(photo.id)}
                disabled={status === "analyzing"}
                className="shrink-0 text-slate-300 dark:text-slate-600 disabled:opacity-40"
                aria-label={`${photo.file.name} 삭제`}
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {errorMessage && <p className="text-sm text-rose-600 dark:text-rose-400">{errorMessage}</p>}

      <button
        type="button"
        onClick={handleAnalyze}
        disabled={!canAnalyze}
        className={
          canAnalyze
            ? "w-full rounded-xl bg-sky-500 py-3.5 text-sm font-bold text-white"
            : "w-full cursor-not-allowed rounded-xl bg-slate-100 dark:bg-slate-800 py-3.5 text-sm font-bold text-slate-400 dark:text-slate-500"
        }
      >
        {status === "analyzing" ? "분석 중..." : "분석하기"}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files) addPhotos(Array.from(event.target.files));
          event.target.value = "";
        }}
      />
    </div>
  );
}
