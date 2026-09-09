"use client";

import { useRef, useState } from "react";
import { UploadIcon, RefreshIcon } from "@/components/ui/icons";

type ImportResult = {
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
  lastSyncedAt: string;
};

// 옵트인 원칙(스펙 #13과 동일): 여기 버튼을 직접 눌렀을 때만 동기화가 일어나고,
// 자동/백그라운드로 외부 캘린더를 읽어오는 코드는 없다.
export function CalendarImportField() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);

  function handleFilePicked(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    setFileName(file.name);
    setUrlInput("");
    setSyncError(null);
    setLastResult(null);

    const reader = new FileReader();
    reader.onload = () => setFileText(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  function handleUrlChange(value: string) {
    setUrlInput(value);
    setFileName(null);
    setFileText(null);
  }

  async function handleSync() {
    if (!fileText && !urlInput.trim()) {
      setSyncError("ICS 파일을 선택하거나 공개 URL을 입력해주세요.");
      return;
    }

    setIsSyncing(true);
    setSyncError(null);
    try {
      const label = fileName ?? "공개 URL 캘린더";
      const response = await fetch("/api/calendar/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          fileText ? { label, icsText: fileText } : { label, sourceUrl: urlInput.trim() }
        ),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body?.error ?? "동기화에 실패했어요.");
      }
      setLastResult(body);
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "동기화에 실패했어요.");
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">캘린더 가져오기</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        다른 캘린더의 일정을 가져와서, 자동 배치가 그 시간을 피하게 할 수 있어요
      </p>

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300"
      >
        <UploadIcon className="h-4 w-4" />
        {fileName ?? "ICS 파일 선택"}
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".ics,text/calendar"
        hidden
        onChange={(event) => handleFilePicked(event.target.files)}
      />

      <input
        value={urlInput}
        onChange={(event) => handleUrlChange(event.target.value)}
        placeholder="또는 공개 ICS URL 붙여넣기"
        className="mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
      />

      <button
        type="button"
        onClick={handleSync}
        disabled={isSyncing || (!fileText && !urlInput.trim())}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        <RefreshIcon className="h-4 w-4" />
        {isSyncing ? "동기화 중..." : "지금 동기화"}
      </button>

      {syncError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{syncError}</p>}
      {lastResult && (
        <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
          {lastResult.importedCount}개 일정을 가져왔어요 (신규 {lastResult.createdCount} · 갱신{" "}
          {lastResult.updatedCount} · 삭제 {lastResult.removedCount}) · 마지막 동기화{" "}
          {new Date(lastResult.lastSyncedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
        </p>
      )}
    </div>
  );
}
