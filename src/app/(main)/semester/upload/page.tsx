"use client";

import { useRef, useState } from "react";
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

export default function SyllabusUploadPage() {
  const router = useRouter();
  const { setFiles: setContextFiles, setCourses } = useSyllabusUpload();
  const [files, setFiles] = useState<AttachedFile[]>([]);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  // 실제 화면 캡처 대신, 이미 저장된 캡처 이미지를 선택하는 방식으로 대체 (TODO: 필요 시 Screen Capture API 검토)
  const captureInputRef = useRef<HTMLInputElement>(null);

  function handleFilesPicked(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const picked = Array.from(fileList).map((file) => ({
      id: crypto.randomUUID(),
      file,
    }));
    setFiles((current) => [...current, ...picked]);
  }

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
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          강의계획서 업로드
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">한 학기 흐름을 자동 정리</p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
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

        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
          <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
          여러 파일 동시 업로드 가능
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

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          disabled={!canAnalyze}
          onClick={handleAnalyze}
          className={
            canAnalyze
              ? "w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
              : "w-full cursor-not-allowed rounded-2xl bg-slate-100 dark:bg-slate-800 py-4 text-base font-bold text-slate-400 dark:text-slate-500"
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
