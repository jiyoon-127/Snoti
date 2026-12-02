"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownIcon, ChevronLeftIcon } from "@/components/ui/icons";
import { GoogleCalendarSyncField } from "@/components/features/settings/GoogleCalendarSyncField";
import { CalendarImportField } from "@/components/features/settings/CalendarImportField";
import { HelpText } from "@/components/features/settings/HelpText";

// `/home/calendar/connect` — 캘린더 연동. 예전엔 설정 화면의 "캘린더" 묶음에 있었는데, 캘린더와 관련된 건 캘린더 탭에서
// 찾는 게 자연스러워서 옮겼다(2026-12-02). 캘린더 탭 맨 위 "연동" 버튼으로 들어온다.
// 내보내기(스노티 → 다른 캘린더)와 가져오기(다른 캘린더 → 스노티)를 제목으로 나눠 방향이 헷갈리지 않게 한다.
// 묶음이 둘뿐이라 접지 않고 항상 펼쳐 둔다(접어 두면 못 찾는다는 피드백).
const CALENDAR_ROUTE = "/home/calendar";

function ConnectSection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="px-1 text-sm font-bold text-slate-700 dark:text-slate-200">{title}</h2>
      <p className="mt-0.5 px-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </section>
  );
}

export default function CalendarConnectPage() {
  const router = useRouter();

  // 알림·홈 카드에서 특정 칸(#calendar-import, #google-calendar)으로 들어오면 그 칸으로 내려간다 — 칸들이 데이터를
  // 불러온 뒤에 그려져서 조금 기다렸다가 찾는다(가져온 일정 후보가 있으면 가져오기 칸이 스스로도 내려간다).
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const timer = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 400);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(CALENDAR_ROUTE)}
          aria-label="캘린더로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">캘린더 연동</h1>
      </div>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pt-6 pb-24">
        <ConnectSection title="내보내기" description="스노티 일정을 다른 캘린더에서 보기">
          {/* Google 캘린더 바로 보내기 + 다른 캘린더 앱용 구독 주소(접힘)를 한 카드로 보여준다. */}
          <GoogleCalendarSyncField />
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">파일로 내보내기 (.ics)</p>
            <HelpText
              text="지금 일정을 파일로 한 번 저장해요"
              more="파일을 받은 그 순간의 일정만 들어가고, 계획이 바뀌어도 따라 바뀌지 않아요. 계속 맞춰 보려면 위의 Google 연결이나 구독 주소를 쓰세요."
            />
            <a
              href="/api/calendar/export.ics"
              download
              className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300"
            >
              <ArrowDownIcon className="h-4 w-4" />
              .ics 파일 다운로드
            </a>
          </div>
        </ConnectSection>

        <ConnectSection title="가져오기" description="다른 캘린더 일정을 스노티로 (KLMS·Google 등)">
          <CalendarImportField />
        </ConnectSection>
      </div>
    </div>
  );
}
