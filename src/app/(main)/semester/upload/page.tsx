"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadMethodCard } from "@/components/features/syllabus/UploadMethodCard";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import {
  DocumentIcon,
  CameraIcon,
  CaptureIcon,
  SparkleIcon,
  XIcon,
} from "@/components/ui/icons";

// `/semester/upload` — 강의계획서 업로드 (ui_designs/01_upload.png)
type AttachedFile = { id: string; file: File };

// 휴대폰 카메라 사진은 보통 3000px 넘게 찍히는데, Gemini는 이미지를 해상도 기준으로
// 토큰을 매겨서 사진이 클수록 분석 비용(토큰)이 확 늘어난다. 글씨를 읽는 데는 이 정도
// 크기면 충분해서, 업로드 전에 브라우저에서 미리 줄여서 보낸다.
const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_QUALITY = 0.85;

async function resizeImageFile(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", IMAGE_QUALITY)
  );
  if (!blob) return file;

  const newName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], newName, { type: "image/jpeg" });
}

export default function SyllabusUploadPage() {
  const router = useRouter();
  const { setFiles: setContextFiles, setCourses } = useSyllabusUpload();
  const [files, setFiles] = useState<AttachedFile[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  // 실제 화면 캡처 대신, 이미 저장된 캡처 이미지를 선택하는 방식으로 대체 (TODO: 필요 시 Screen Capture API 검토)
  const captureInputRef = useRef<HTMLInputElement>(null);
  // 드래그가 자식 요소들 사이를 넘나들 때마다 dragenter/dragleave가 반복돼서, 카운터로 세어
  // 0이 될 때만("페이지 밖으로 완전히 나갔을 때") 드롭 영역 강조를 꺼야 깜빡이지 않는다.
  const dragDepthRef = useRef(0);

  async function addFiles(newFiles: File[]) {
    if (newFiles.length === 0) return;
    const picked = await Promise.all(
      newFiles.map(async (file) => ({
        id: crypto.randomUUID(),
        file: file.type.startsWith("image/") ? await resizeImageFile(file) : file,
      }))
    );
    setFiles((current) => [...current, ...picked]);
  }

  function handleFilesPicked(fileList: FileList | null) {
    if (!fileList) return;
    addFiles(Array.from(fileList));
  }

  function handleDragEnter(event: React.DragEvent) {
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingOver(true);
  }

  function handleDragOver(event: React.DragEvent) {
    // 브라우저 기본 동작은 "드롭 불가" 표시라, 여기서 막아야 실제로 드롭이 된다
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
    handleFilesPicked(event.dataTransfer.files);
  }

  // 강의계획서를 캡처해서 클립보드에 복사해온 경우(예: Ctrl+PrtScn) 바로 붙여넣을 수 있게.
  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      const items = event.clipboardData?.items;
      if (!items) return;
      const pastedFiles = Array.from(items)
        .filter((item) => item.kind === "file")
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (pastedFiles.length > 0) {
        addFiles(pastedFiles);
      }
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  function removeFile(id: string) {
    setFiles((current) => current.filter((file) => file.id !== id));
  }

  function handleAnalyze() {
    // 이번 업로드 세션을 새로 시작하는 것이므로 이전 분석 결과는 비운다
    setCourses(null);
    setContextFiles(files.map((entry) => entry.file));
    router.push("/semester/analyzing");
  }

  const canAnalyze = files.length > 0;

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-4 pt-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          강의계획서 업로드
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">한 학기 흐름을 자동 정리</p>
      </div>

      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={
          isDraggingOver
            ? "flex-1 overflow-y-auto rounded-2xl border-2 border-dashed border-sky-400 bg-sky-50/50 dark:bg-sky-500/10 px-4 py-6"
            : "flex-1 overflow-y-auto border-2 border-dashed border-transparent px-4 py-6"
        }
      >
        <div className="flex flex-col gap-3">
          <UploadMethodCard
            icon={<DocumentIcon className="h-5 w-5" />}
            title="PDF/워드 업로드"
            subtitle="파일에서 바로"
            onClick={() => pdfInputRef.current?.click()}
          />
          <UploadMethodCard
            icon={<CameraIcon className="h-5 w-5" />}
            title="사진 촬영"
            subtitle="종이 강의계획서"
            onClick={() => photoInputRef.current?.click()}
          />
          <UploadMethodCard
            icon={<CaptureIcon className="h-5 w-5" />}
            title="화면 캡처"
            subtitle="학교 웹사이트"
            onClick={() => captureInputRef.current?.click()}
          />
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
          <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
          여러 파일 동시 업로드 · 드래그해서 놓기 · 복사한 이미지 붙여넣기(Ctrl+V) 가능
        </div>
        <p className="mt-2 px-1 text-xs text-slate-400 dark:text-slate-500">
          한글(.hwp) 파일은 먼저 PDF로 내보낸 뒤 업로드해주세요
        </p>

        {files.length > 0 && (
          <div className="mt-6 flex flex-col gap-2">
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              첨부된 파일 {files.length}개
            </p>
            {files.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3"
              >
                <span className="truncate text-sm text-slate-700 dark:text-slate-200">
                  {entry.file.name}
                </span>
                <button
                  type="button"
                  onClick={() => removeFile(entry.id)}
                  className="shrink-0 text-slate-300 dark:text-slate-600"
                  aria-label={`${entry.file.name} 삭제`}
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="px-4 pb-8 pt-4">
        <button
          type="button"
          disabled={!canAnalyze}
          onClick={handleAnalyze}
          className={
            canAnalyze
              ? "w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
              : "w-full cursor-not-allowed rounded-xl bg-slate-100 dark:bg-slate-800 py-4 text-base font-bold text-slate-400 dark:text-slate-500"
          }
        >
          분석 시작하기
        </button>
      </div>

      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        multiple
        hidden
        onChange={(event) => handleFilesPicked(event.target.files)}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        hidden
        onChange={(event) => handleFilesPicked(event.target.files)}
      />
      <input
        ref={captureInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => handleFilesPicked(event.target.files)}
      />
    </div>
  );
}
