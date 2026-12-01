"use client";

import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ChevronRightIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { calendarFeedUrl, issueCalendarFeedToken, loadCalendarFeedToken } from "@/lib/supabase/calendarFeed";

// 구글 캘린더 구독 — 파일 내보내기는 한 번 내려받은 그때 일정만 들어가지만, 구독 주소를 한 번 "URL로 추가"해
// 두면 구글 캘린더가 주기적으로 다시 가져가서 스노티 계획이 바뀌어도 따라 바뀐다. 구글 캘린더에는
// "Snoti"라는 캘린더 하나로 묶여 보여서 색을 따로 정하거나 켜고 끌 수 있다.
// 구글이 다시 가져가는 주기는 구글이 정한다(보통 몇 시간~하루) — 바로 반영되지 않는다고 안내한다.
const GOOGLE_STEPS = [
  "컴퓨터에서 Google 캘린더(calendar.google.com)를 열어요",
  "왼쪽 '다른 캘린더' 옆 + → 'URL로 추가'를 눌러요",
  "아래 주소를 붙여넣고 '캘린더 추가'를 눌러요",
];
// Google 캘린더 바로 보내기(GoogleCalendarSyncField) 카드 안에 들어갈 때 — Google 사용자는 바로 보내기를 쓰므로
// 구독 주소는 애플·아웃룩 등 다른 캘린더 앱용으로 안내한다.
const OTHER_APP_STEPS = [
  "아이폰: 설정 → 캘린더 → 계정 → 계정 추가 → 기타 → '구독 캘린더 추가'",
  "Mac 캘린더: 파일 → '새로운 캘린더 구독'",
  "아웃룩: 캘린더 추가 → '웹에서 구독'",
];

// embedded: Google 캘린더 바로 보내기 카드 안에 접힌 채로 들어간다(설정 화면에서 두 카드를 하나로 합침).
export function CalendarFeedField({ embedded = false }: { embedded?: boolean }) {
  // undefined: 불러오는 중, null: 아직 안 만듦
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [isIssuing, setIsIssuing] = useState(false);
  const [isConfirmingReissue, setIsConfirmingReissue] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadCalendarFeedToken(createClient())
      .then((result) => {
        if (!cancelled) setToken(result);
      })
      .catch(() => {
        if (!cancelled) setToken(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleIssue() {
    setIsConfirmingReissue(false);
    setIsIssuing(true);
    setError(null);
    try {
      setToken(await issueCalendarFeedToken(createClient()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "주소를 만들지 못했어요.");
    } finally {
      setIsIssuing(false);
    }
  }

  const url = token ? calendarFeedUrl(window.location.origin, token) : null;

  async function handleCopy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("복사했어요");
    } catch {
      setNotice("복사에 실패했어요. 주소를 길게 눌러 복사해주세요");
    }
    setTimeout(() => setNotice(null), 2000);
  }

  const steps = embedded ? OTHER_APP_STEPS : GOOGLE_STEPS;

  const body = (
    <>
      {token === undefined ? null : url === null ? (
        <button
          type="button"
          onClick={handleIssue}
          disabled={isIssuing}
          className="mt-3 w-full rounded-xl bg-sky-500 py-3 text-sm font-bold text-white disabled:opacity-60"
        >
          {isIssuing ? "만드는 중..." : "구독 주소 만들기"}
        </button>
      ) : (
        <>
          {/* 다른 캘린더 앱 안내는 순서가 아니라 앱별 방법이라 점 목록으로 보여준다. */}
          <ol className={`mt-3 space-y-0.5 pl-4 ${embedded ? "list-disc" : "list-decimal"}`}>
            {steps.map((step) => (
              <li key={step} className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                {step}
              </li>
            ))}
          </ol>
          <div className="mt-3 flex items-center gap-2">
            <input
              readOnly
              value={url}
              onFocus={(event) => event.currentTarget.select()}
              aria-label="구독 주소"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 outline-none"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="shrink-0 rounded-xl bg-sky-500 px-4 py-2 text-sm font-bold text-white"
            >
              복사
            </button>
          </div>
          {notice && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>}
          <p className="mt-2 text-xs leading-5 text-slate-400 dark:text-slate-500">
            {embedded ? "캘린더 앱이" : "Google이"} 몇 시간마다 가져가서 바뀐 계획은 조금 늦게 보일 수 있어요. 이 주소를 아는
            사람은 내 일정을 볼 수 있으니 다른 사람에게 보내지 마세요.
          </p>
          <button
            type="button"
            onClick={() => setIsConfirmingReissue(true)}
            disabled={isIssuing}
            className="mt-2 text-xs font-semibold text-slate-500 underline dark:text-slate-400 disabled:opacity-60"
          >
            {isIssuing ? "만드는 중..." : "주소 새로 만들기"}
          </button>
        </>
      )}
      {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      {isConfirmingReissue && (
        <ConfirmDialog
          title="주소를 새로 만들까요?"
          message={"지금 주소는 바로 끊겨서 Google 캘린더에서 더 이상 업데이트되지 않아요.\n새 주소를 다시 추가해야 해요."}
          confirmLabel="새로 만들기"
          cancelLabel="아니요"
          onConfirm={handleIssue}
          onCancel={() => setIsConfirmingReissue(false)}
        />
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="mt-3">
        <button
          type="button"
          onClick={() => setIsOpen((current) => !current)}
          aria-expanded={isOpen}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
        >
          애플·아웃룩 캘린더에서 보기
          <ChevronRightIcon className={`h-4 w-4 transition-transform ${isOpen ? "-rotate-90" : "rotate-90"}`} />
        </button>
        {isOpen && (
          <>
            <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
              구독 주소를 캘린더 앱에 한 번 추가해 두면 스노티 일정이 &lsquo;Snoti&rsquo; 캘린더로 함께 보이고 계획이
              바뀌면 따라 바뀌어요
            </p>
            {body}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Google 캘린더에서 보기</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        구독 주소를 한 번 추가해 두면, 스노티가 잡은 공부 시간과 일정이 Google 캘린더에 &lsquo;Snoti&rsquo;
        캘린더로 함께 보이고 계획이 바뀌면 따라 바뀌어요
      </p>
      {body}
    </div>
  );
}
