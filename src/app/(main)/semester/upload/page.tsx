"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadMethodCard } from "@/components/features/syllabus/UploadMethodCard";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import { resizeImageFile } from "@/lib/image/resizeImage";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE_MESSAGE, totalBytes } from "@/lib/syllabus/uploadLimit";
import {
  DocumentIcon,
  CameraIcon,
  CaptureIcon,
  SparkleIcon,
  XIcon,
} from "@/components/ui/icons";

// `/semester/upload` — 강의계획서 업로드 (ui_designs/01_upload.png)
// 한 번의 업로드 세션 = 한 과목. 여기서 올리는 파일/사진은 몇 개든, 어떤 방식으로 넣든 전부
// 하나의 과목 자료로 합쳐서 분석한다. 다른 과목을 추가하려면 이 화면을 다시 열어야 한다
// (학기 화면의 "+ 과목 추가"로 다시 들어올 수 있음).
type AttachedFile = { id: string; file: File };

const DOCUMENT_ACCEPT =
  "application/pdf,.docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation";
// 변환 서버(작업명세서 #27)가 켜져 있을 때만 한글·옛 오피스 파일도 고를 수 있다.
const CONVERTIBLE_ACCEPT = ",.hwp,.hwpx,.doc,.ppt";

export default function SyllabusUploadPage() {
  const router = useRouter();
  const { setFileGroups, setCourses } = useSyllabusUpload();
  const [files, setFiles] = useState<AttachedFile[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [canConvert, setCanConvert] = useState(false);
  const [sizeError, setSizeError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/syllabus/convert")
      .then((response) => response.json())
      .then((body: { enabled?: boolean }) => setCanConvert(Boolean(body.enabled)))
      .catch(() => {});
  }, []);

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
    setSizeError(null);
  }

  function removeFile(id: string) {
    setFiles((current) => current.filter((file) => file.id !== id));
    setSizeError(null);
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

  function handleAnalyze() {
    // 서버가 받을 수 있는 크기를 넘으면 분석 화면으로 넘어가기 전에 바로 알려준다(uploadLimit.ts).
    if (totalBytes(files.map((entry) => entry.file)) > MAX_UPLOAD_BYTES) {
      setSizeError(UPLOAD_TOO_LARGE_MESSAGE);
      return;
    }
    // 이번 업로드 세션을 새로 시작하는 것이므로 이전 분석 결과는 비운다
    setCourses(null);
    // 이 화면에서 올린 건 전부 한 과목 자료라, 그룹을 하나로만 만든다.
    setFileGroups([files.map((entry) => entry.file)]);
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
            ? "flex-1 overflow-y-auto rounded-2xl border-2 border-dashed border-sky-400 bg-sky-50/50 dark:bg-sky-500/10 px-4 pt-6 pb-24"
            : "flex-1 overflow-y-auto border-2 border-dashed border-transparent px-4 pt-6 pb-24"
        }
      >
        <div className="flex flex-col gap-3">
          <UploadMethodCard
            icon={<DocumentIcon className="h-5 w-5" />}
            title={canConvert ? "PDF/한글/워드/PPT 업로드" : "PDF/워드/PPT 업로드"}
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
          여러 파일 동시 업로드 · 드래그해서 놓기 · 복사한 이미지 붙여넣기(Ctrl+V)
        </div>
        <p className="mt-2 px-1 text-xs text-slate-400 dark:text-slate-500">
          여기서 올리는 자료는 모두 한 과목으로 합쳐서 분석돼요. 다른 과목은 이 화면을 다시 열어서
          따로 올려주세요.{" "}
          {canConvert
            ? "한글·워드·PPT 파일은 PDF로 바꿔서 분석해요"
            : "한글(.hwp) 파일은 먼저 PDF로 내보낸 뒤 업로드해주세요"}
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
        {sizeError && (
          <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
            {sizeError}
          </p>
        )}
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
        accept={canConvert ? DOCUMENT_ACCEPT + CONVERTIBLE_ACCEPT : DOCUMENT_ACCEPT}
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
