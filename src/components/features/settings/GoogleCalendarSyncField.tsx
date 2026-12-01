"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

// 구글 캘린더로 바로 보내기(0053) — 구글 계정을 연결하면 Snoti 일정(가져온 일정 제외)이 구글의 'Snoti' 캘린더에
// 5분 안에 자동으로 들어간다. 구독 주소(CalendarFeedField)는 구글이 몇 시간마다 가져가서 늦게 보이는 대신,
// 구글 연결 없이 쓸 수 있어서 함께 둔다. 서버에 GOOGLE_CALENDAR_* 환경변수가 없으면 이 칸은 보이지 않는다.
type Status =
  | { enabled: false }
  | {
      enabled: true;
      connected: boolean;
      needsReconnect: boolean;
      lastSyncedAt: string | null;
      lastError: string | null;
      editedCount: number;
    };

const CONNECT_URL = "/api/calendar/google/connect";
const RESULT_MESSAGES: Record<string, string> = {
  connected: "연결했어요. 일정이 Google 캘린더의 'Snoti' 캘린더에 들어가요",
  denied: "연결을 취소했어요. 권한 화면에서 캘린더 권한에 체크해야 연결돼요",
  error: "연결하지 못했어요. 잠시 후 다시 시도해주세요",
};

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

export function GoogleCalendarSyncField() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<"sync" | "resync" | "disconnect" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const shouldScrollRef = useRef(false);

  async function fetchStatus(): Promise<Status | null> {
    const response = await fetch("/api/calendar/google");
    return response.ok ? response.json() : null;
  }

  async function loadStatus() {
    const next = await fetchStatus();
    if (next) setStatus(next);
  }

  useEffect(() => {
    // 구글 연결 화면에서 돌아온 경우(?google=…) 결과를 알려주고, 주소에서는 지운다.
    const result = new URLSearchParams(window.location.search).get("google");
    const message = result ? RESULT_MESSAGES[result] : undefined;
    if (message) window.history.replaceState(null, "", `${window.location.pathname}#google-calendar`);
    fetchStatus()
      .then((next) => {
        if (next) setStatus(next);
        if (!message) return;
        if (result === "connected") setNotice(message);
        else setError(message);
        shouldScrollRef.current = true;
      })
      .catch(() => {});
  }, []);

  // 돌아온 결과를 보여줄 때 이 칸이 화면에 보이게 내린다(칸은 상태를 불러온 뒤에 그려진다).
  useEffect(() => {
    if (!shouldScrollRef.current || !status) return;
    shouldScrollRef.current = false;
    document.getElementById("google-calendar")?.scrollIntoView({ block: "center" });
  }, [status, notice, error]);

  async function run(action: "sync" | "resync" | "disconnect") {
    setIsConfirmingDisconnect(false);
    setBusy(action);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/calendar/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "처리하지 못했어요.");
      if (action === "disconnect") setNotice("연결을 해제했어요");
      else if (body?.remaining > 0) setNotice("일정이 많아서 나머지는 몇 분 안에 이어서 들어가요");
      else setNotice("Google 캘린더에 반영했어요");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "처리하지 못했어요.");
    } finally {
      setBusy(null);
    }
  }

  if (!status || !status.enabled) return null;

  return (
    <div id="google-calendar" className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Google 캘린더에 바로 보내기</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Google 계정을 연결하면 스노티 일정이 Google 캘린더의 &lsquo;Snoti&rsquo; 캘린더에 5분 안에 자동으로 들어가요
        (다른 캘린더에서 가져온 일정은 빼요). 스노티는 이 캘린더만 다루고, 다른 Google 일정은 보지 않아요
      </p>

      {!status.connected ? (
        <a
          href={CONNECT_URL}
          className="mt-3 flex w-full items-center justify-center rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
        >
          Google 캘린더 연결하기
        </a>
      ) : status.needsReconnect ? (
        <>
          <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">
            Google 연결이 끊겼어요. 다시 연결해야 일정이 계속 들어가요
          </p>
          <a
            href={CONNECT_URL}
            className="mt-2 flex w-full items-center justify-center rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
          >
            다시 연결하기
          </a>
        </>
      ) : (
        <>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            연결됨{status.lastSyncedAt ? ` · 마지막 반영 ${timeLabel(status.lastSyncedAt)}` : ""}
          </p>
          {status.lastError && <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{status.lastError}</p>}
          <button
            type="button"
            onClick={() => run("sync")}
            disabled={busy !== null}
            className="mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-60"
          >
            {busy === "sync" ? "반영하는 중..." : "지금 반영하기"}
          </button>
          {status.editedCount > 0 && (
            <div className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2">
              <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                Google에서 직접 고치거나 지운 일정 {status.editedCount}개는 스노티가 바꾸지 않고 그대로 둬요
              </p>
              <button
                type="button"
                onClick={() => run("resync")}
                disabled={busy !== null}
                className="mt-1 text-xs font-semibold text-sky-600 underline dark:text-sky-400 disabled:opacity-60"
              >
                {busy === "resync" ? "맞추는 중..." : "다시 스노티 일정에 맞추기"}
              </button>
            </div>
          )}
          <p className="mt-2 text-xs leading-5 text-slate-400 dark:text-slate-500">
            아래 구독 주소를 Google 캘린더에 추가해 두었다면, 일정이 두 번 보이지 않게 Google 캘린더에서 그 구독은 지워주세요.
          </p>
          <button
            type="button"
            onClick={() => setIsConfirmingDisconnect(true)}
            disabled={busy !== null}
            className="mt-2 text-xs font-semibold text-slate-500 underline dark:text-slate-400 disabled:opacity-60"
          >
            {busy === "disconnect" ? "해제하는 중..." : "연결 해제"}
          </button>
        </>
      )}

      {notice && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>}
      {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      {isConfirmingDisconnect && (
        <ConfirmDialog
          title="연결을 해제할까요?"
          message={"Google 캘린더의 'Snoti' 캘린더와 그 안의 일정이 지워져요.\n스노티 앱의 일정은 그대로예요."}
          confirmLabel="해제"
          cancelLabel="아니요"
          onConfirm={() => run("disconnect")}
          onCancel={() => setIsConfirmingDisconnect(false)}
        />
      )}
    </div>
  );
}
