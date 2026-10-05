"use client";

import { useEffect, useRef, useState } from "react";
import { UploadIcon, RefreshIcon, HelpCircleIcon, TrashIcon } from "@/components/ui/icons";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { createClient } from "@/lib/supabase/client";
import {
  loadCalendarImports,
  setCalendarAutoSyncEnabled,
  deleteCalendarImport,
  type CalendarImportSummary,
} from "@/lib/supabase/calendarImports";

// 캘린더 서비스별로 "구독용 URL"을 어디서 받는지가 다 달라서, 자주 쓰는 것들만 짧게 안내한다.
const IMPORT_GUIDES = [
  {
    key: "klms",
    title: "KLMS(학교 강의 캘린더)",
    steps: [
      "KLMS 로그인 → 캘린더 메뉴 이동",
      "주소창에 klms.kaist.ac.kr/calendar/export.php 입력",
      "\"Events to export\"에서 \"전체\"(All) 선택 — \"강좌 관련 일정\"을 고르면 과제 마감일이 빠질 수 있어요",
      "기간은 \"다가오는 일정\"(Recent / upcoming) 선택 후 \"달력 URL 가져옴\" 클릭 (\"내보냄\" 아님)",
      "나온 URL을 복사해서 위 입력창에 붙여넣기",
    ],
  },
  {
    key: "google",
    title: "Google 캘린더",
    steps: [
      "calendar.google.com 접속",
      "왼쪽 \"내 캘린더\"에서 원하는 캘린더에 마우스를 올리고 점 3개(⋮) 클릭 → \"설정 및 공유\"",
      "\"캘린더 통합\" 항목에서 \"비공개 주소(iCal 형식)\" 링크 복사",
      "그 URL을 위 입력창에 붙여넣기",
    ],
  },
  {
    key: "etc",
    title: "그 외(Outlook, Apple 캘린더 등)",
    steps: [
      "캘린더 앱/사이트의 설정에서 \"공유\", \"게시\", \"구독\", \"iCal\" 같은 단어 찾기",
      "생성된 URL(보통 http(s):// 또는 webcal://로 시작)을 복사해서 위 입력창에 붙여넣기",
    ],
  },
] as const;

type ImportResult = {
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
};

function formatSyncedAt(iso: string | null): string {
  if (!iso) return "아직 동기화 안 함";
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

// 옵트인 원칙(스펙 #13과 동일): 직접 "지금 동기화"를 누르거나, 각 캘린더의 "자동 정기 동기화" 토글을
// 사용자가 직접 켰을 때만 동기화가 일어난다. 토글을 켜지 않으면 자동/백그라운드 동기화는 없다.
export function CalendarImportField() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  // 동기화해둔 캘린더 전체 목록 — 설정 화면에 리스트로 보여준다.
  const [imports, setImports] = useState<CalendarImportSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function refreshImports() {
    try {
      const supabase = createClient();
      const result = await loadCalendarImports(supabase);
      setImports(result);
    } catch (error) {
      setListError(error instanceof Error ? error.message : "목록을 불러오지 못했어요.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const result = await loadCalendarImports(supabase);
        if (!cancelled) setImports(result);
      } catch (error) {
        if (!cancelled) {
          setListError(error instanceof Error ? error.message : "목록을 불러오지 못했어요.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleToggleAutoSync(importId: string, next: boolean) {
    setImports((current) =>
      (current ?? []).map((item) => (item.id === importId ? { ...item, autoSyncEnabled: next } : item))
    );
    setTogglingId(importId);
    try {
      const supabase = createClient();
      await setCalendarAutoSyncEnabled(supabase, importId, next);
    } catch (error) {
      setImports((current) =>
        (current ?? []).map((item) => (item.id === importId ? { ...item, autoSyncEnabled: !next } : item))
      );
      setListError(error instanceof Error ? error.message : "자동 동기화 설정을 저장하지 못했어요.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDeleteImport(importId: string) {
    setDeletingId(importId);
    setListError(null);
    try {
      const supabase = createClient();
      await deleteCalendarImport(supabase, importId);
      setImports((current) => (current ?? []).filter((item) => item.id !== importId));
    } catch (error) {
      setListError(error instanceof Error ? error.message : "삭제하지 못했어요.");
    } finally {
      setDeletingId(null);
    }
  }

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
      setFileName(null);
      setFileText(null);
      setUrlInput("");
      await refreshImports();
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "동기화에 실패했어요.");
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">캘린더 가져오기</p>
        <button
          type="button"
          onClick={() => setShowGuide((prev) => !prev)}
          aria-label="캘린더 가져오는 법 안내"
          aria-expanded={showGuide}
          className="text-slate-300 dark:text-slate-600"
        >
          <HelpCircleIcon className="h-5 w-5" />
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        다른 캘린더의 일정을 가져와서, 자동 배치가 그 시간을 피하게 할 수 있어요
      </p>

      {showGuide && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
          {IMPORT_GUIDES.map((guide) => (
            <div key={guide.key}>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{guide.title}</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                {guide.steps.map((step, index) => (
                  <li key={index} className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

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
          {lastResult.updatedCount} · 삭제 {lastResult.removedCount})
        </p>
      )}

      {imports && imports.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">동기화한 캘린더</p>
          {imports.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {item.label}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                  마지막 동기화 {formatSyncedAt(item.lastSyncedAt)}
                </p>
              </div>
              {item.sourceUrl && (
                <ToggleSwitch
                  checked={item.autoSyncEnabled}
                  onChange={(next) => handleToggleAutoSync(item.id, next)}
                  label={`${item.label} 자동 정기 동기화`}
                />
              )}
              {togglingId === item.id && (
                <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">저장 중</span>
              )}
              <button
                type="button"
                onClick={() => handleDeleteImport(item.id)}
                disabled={deletingId === item.id}
                aria-label={`${item.label} 삭제`}
                className="shrink-0 text-slate-300 dark:text-slate-600 disabled:opacity-40"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
          {imports.some((item) => item.sourceUrl) && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              자동 정기 동기화를 켜두면 매일 한 번씩 알아서 다시 불러와요
            </p>
          )}
        </div>
      )}
      {listError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{listError}</p>}
    </div>
  );
}
