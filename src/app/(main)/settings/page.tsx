"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ThemeToggle } from "@/components/features/settings/ThemeToggle";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { CalendarImportField } from "@/components/features/settings/CalendarImportField";
import { GoogleCalendarSyncField } from "@/components/features/settings/GoogleCalendarSyncField";
import { HelpText } from "@/components/features/settings/HelpText";
import { FeedbackField } from "@/components/features/settings/FeedbackField";
import { PreferredWindowsField } from "@/components/features/settings/PreferredWindowsField";
import { SleepScheduleField } from "@/components/features/settings/SleepScheduleField";
import { NotificationTypesField } from "@/components/features/settings/NotificationTypesField";
import { StatusCardField } from "@/components/features/settings/StatusCardField";
import { FriendAvatar } from "@/components/features/friends/FriendAvatar";
import { AVATAR_COLORS, DEFAULT_AVATAR_COLOR } from "@/lib/supabase/friends";
import type { PreferredWindow, SleepSchedule } from "@/lib/scheduling/placeStudyBlocks";
import { ChevronLeftIcon, ChevronRightIcon, LogOutIcon, ArrowDownIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { requestTutorialReplay } from "@/lib/tutorial";
import { loadProfile, updateDisplayName, updateAvatarColor, updatePreferences, updateSleepSchedule } from "@/lib/supabase/profile";
import {
  isPushSupported,
  getExistingPushSubscription,
  enablePushNotifications,
  disablePushNotifications,
} from "@/lib/notifications/push";

// `/settings` — 계정 상태 확인, 이메일 계정 만들기, 로그아웃, 닉네임 수정
const HOME_ROUTE = "/home";
const LOGIN_ROUTE = "/login";
const MIN_PASSWORD_LENGTH = 6;

type AccountState = {
  isAnonymous: boolean;
  email: string | null;
};

export default function SettingsPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountState | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [avatarColor, setAvatarColor] = useState<string | null>(null);
  const [preferredWindows, setPreferredWindows] = useState<PreferredWindow[]>([]);
  const [dailyMaxMinutesInput, setDailyMaxMinutesInput] = useState("");
  const [sleep, setSleep] = useState<SleepSchedule>({ bedtime: null, wakeTime: null });
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);

  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [pushEnabled, setPushEnabled] = useState(false);
  // 서버 렌더 시점엔 window가 없어서 판단할 수 없으니, 하이드레이션 불일치를 피하려고
  // 일단 "지원함"으로 시작했다가 마운트 후 클라이언트에서 실제 값으로 바꾼다.
  const [pushSupported, setPushSupported] = useState(true);
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [{ data: userResult }, profile] = await Promise.all([
          supabase.auth.getUser(),
          loadProfile(supabase),
        ]);

        if (!cancelled) {
          setAccount({
            isAnonymous: userResult.user?.is_anonymous ?? true,
            email: userResult.user?.email ?? null,
          });
          setDisplayName(profile?.displayName ?? "");
          setAvatarColor(profile?.avatarColor ?? DEFAULT_AVATAR_COLOR);
          if (profile) {
            setPreferredWindows(profile.preferredWindows);
            setSleep(profile.sleep);
            setDailyMaxMinutesInput(
              profile.preferredDailyMaxMinutes !== null
                ? String(profile.preferredDailyMaxMinutes)
                : ""
            );
          }
        }

        setPushSupported(isPushSupported());
        const existingSubscription = await getExistingPushSubscription();
        if (!cancelled) setPushEnabled(existingSubscription !== null);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "계정 정보를 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleTogglePush(next: boolean) {
    setIsTogglingPush(true);
    setPushError(null);
    try {
      if (next) {
        await enablePushNotifications();
      } else {
        await disablePushNotifications();
      }
      setPushEnabled(next);
    } catch (error) {
      setPushError(error instanceof Error ? error.message : "알림 설정을 바꾸지 못했어요.");
    } finally {
      setIsTogglingPush(false);
    }
  }

  async function handleSaveDisplayName(next: string) {
    setDisplayName(next);
    try {
      const supabase = createClient();
      await updateDisplayName(supabase, next);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "표시 이름을 저장하지 못했어요."
      );
    }
  }

  async function handleSaveAvatarColor(next: string) {
    const previous = avatarColor;
    setAvatarColor(next);
    try {
      const supabase = createClient();
      await updateAvatarColor(supabase, next);
    } catch (error) {
      setAvatarColor(previous);
      setLoadError(
        error instanceof Error ? error.message : "프로필 색을 저장하지 못했어요."
      );
    }
  }

  async function persistPreferences(nextWindows: PreferredWindow[], nextDailyMaxInput: string) {
    try {
      const supabase = createClient();
      const parsedDailyMax = Number(nextDailyMaxInput);
      await updatePreferences(supabase, {
        preferredWindows: nextWindows,
        preferredDailyMaxMinutes:
          nextDailyMaxInput && Number.isFinite(parsedDailyMax) ? parsedDailyMax : null,
      });
    } catch (error) {
      setPreferencesError(
        error instanceof Error ? error.message : "선호 설정을 저장하지 못했어요."
      );
    }
  }

  function handleChangeWindows(next: PreferredWindow[]) {
    setPreferredWindows(next);
    persistPreferences(next, dailyMaxMinutesInput);
  }

  async function handleSleepChange(next: SleepSchedule) {
    const previous = sleep;
    setSleep(next);
    try {
      await updateSleepSchedule(createClient(), next);
    } catch (error) {
      setSleep(previous);
      setPreferencesError(error instanceof Error ? error.message : "수면 시간을 저장하지 못했어요.");
    }
  }

  function handleDailyMaxMinutesChange(value: string) {
    setDailyMaxMinutesInput(value);
    persistPreferences(preferredWindows, value);
  }

  async function handleCreateAccount(event: React.FormEvent) {
    event.preventDefault();

    if (!email.trim() || password.length < MIN_PASSWORD_LENGTH) {
      setCreateError(`이메일과 ${MIN_PASSWORD_LENGTH}자 이상의 비밀번호를 입력해주세요.`);
      return;
    }

    setIsCreatingAccount(true);
    setCreateError(null);
    setCreateNotice(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.updateUser({
        email: email.trim(),
        password,
      });

      if (error) {
        throw new Error(error.message);
      }

      // 이메일 확인이 꺼져 있으면 이 시점에 이미 email_confirmed_at이 채워져 있고,
      // 켜져 있으면 사용자가 메일함의 링크를 눌러야 채워진다 — 응답을 보고 문구를 다르게 보여준다.
      if (data.user?.email_confirmed_at) {
        setCreateNotice("계정이 바로 만들어졌어요! 이제 이 이메일로 다른 기기에서도 로그인할 수 있어요.");
      } else {
        setCreateNotice(
          "확인 이메일을 보냈어요. 메일함에서 링크를 눌러 완료해주세요. (확인 전까지도 지금처럼 계속 사용할 수 있어요)"
        );
      }
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "계정을 만들지 못했어요."
      );
    } finally {
      setIsCreatingAccount(false);
    }
  }

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push(HOME_ROUTE);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "로그아웃하지 못했어요.");
      setIsLoggingOut(false);
    }
  }

  if (!loadError && (!account || displayName === null)) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">설정</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {account && displayName !== null && (
          <div className="flex flex-col gap-3">
            <SettingsSection title="프로필">
              <EditableField
                label="표시 이름"
                value={displayName}
                onChange={handleSaveDisplayName}
              />
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">프로필 색</p>
                <div className="mt-3 flex items-center gap-3">
                  <FriendAvatar colorClass={avatarColor ?? DEFAULT_AVATAR_COLOR} />
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`프로필 색 ${color}`}
                        onClick={() => handleSaveAvatarColor(color)}
                        className={`h-8 w-8 rounded-full ${color} ${
                          avatarColor === color
                            ? "ring-2 ring-offset-2 ring-slate-900 dark:ring-offset-slate-900 dark:ring-slate-50"
                            : ""
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </SettingsSection>
            <SettingsSection title="알림">
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">알림 받기</p>
                    <HelpText
                      text="공부 시작·아침·저녁·친구 알림을 받아요"
                      more="휴대폰 알림(푸시)으로 보내요. 꺼 두어도 앱 안의 알림함에는 계속 쌓여요."
                    />
                  </div>
                  <ToggleSwitch
                    checked={pushEnabled}
                    onChange={handleTogglePush}
                    label="알림 받기"
                  />
                </div>
                {!pushSupported && (
                  <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                    이 브라우저는 웹 푸시를 지원하지 않아요.
                  </p>
                )}
                {isTogglingPush && (
                  <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">처리 중...</p>
                )}
                {pushError && (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{pushError}</p>
                )}
                {pushEnabled && <NotificationTypesField />}
                {pushEnabled && <StatusCardField />}
              </div>
            </SettingsSection>
            <SettingsSection title="공부 계획" openForHashes={["sleep"]}>
              <PreferredWindowsField
                windows={preferredWindows}
                onChange={handleChangeWindows}
                dailyMaxMinutes={dailyMaxMinutesInput}
                onDailyMaxMinutesChange={handleDailyMaxMinutesChange}
              />
              <SleepScheduleField sleep={sleep} onChange={handleSleepChange} />
              {preferencesError && (
                <p className="text-sm text-rose-600 dark:text-rose-400">{preferencesError}</p>
              )}
            </SettingsSection>
            <SettingsSection title="캘린더" openForHashes={["calendar-import", "google-calendar"]}>
              {/* 내보내기(스노티 → 다른 캘린더) 먼저, 가져오기(다른 캘린더 → 스노티)는 맨 아래 — 섞여 있으면 헷갈린다는 피드백.
                  Google 캘린더 바로 보내기 + 다른 캘린더 앱용 구독 주소(접힘)는 한 카드로 보여준다. */}
              <GoogleCalendarSyncField />
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  파일로 내보내기 (.ics)
                </p>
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
              <CalendarImportField />
            </SettingsSection>
            <SettingsSection title="화면">
              <ThemeToggle />
            </SettingsSection>
            <SettingsSection title="도움말">
              <button
                type="button"
                onClick={() => { requestTutorialReplay(); router.push(HOME_ROUTE); }}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="block text-sm font-semibold text-slate-600 dark:text-slate-300">튜토리얼 다시 보기</span>
                <span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">핵심 기능 5가지를 실제 화면에서 살펴봐요</span>
              </button>
              <FeedbackField />
            </SettingsSection>
            <SettingsSection title="계정">
              {account.isAnonymous ? (
                <>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">게스트로 사용 중</p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      지금 브라우저에만 저장돼 있어요. 이메일로 계정을 만들면 다른 기기에서도
                      지금까지 등록한 과목·일정·스트릭 기록을 그대로 이어서 쓸 수 있어요.
                    </p>
                  </div>

                  <form onSubmit={handleCreateAccount} className="flex flex-col gap-3">
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="이메일"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                    />
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={`비밀번호 (${MIN_PASSWORD_LENGTH}자 이상)`}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                    />

                    {createError && (
                      <p className="text-sm text-rose-600 dark:text-rose-400">{createError}</p>
                    )}
                    {createNotice && (
                      <p className="text-sm text-emerald-600 dark:text-emerald-400">{createNotice}</p>
                    )}

                    <button
                      type="submit"
                      disabled={isCreatingAccount}
                      className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
                    >
                      {isCreatingAccount ? "만드는 중..." : "이메일로 계정 만들기"}
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={() => router.push(LOGIN_ROUTE)}
                    className="text-sm font-semibold text-sky-600 dark:text-sky-400"
                  >
                    이미 계정이 있으신가요? 로그인
                  </button>
                </>
              ) : (
                <>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
                    <p className="text-sm text-slate-400 dark:text-slate-500">이메일</p>
                    <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">{account.email}</p>
                  </div>

                  <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
                    다시 들어올 땐 이메일·비밀번호(또는 구글)로 로그인해요. 기록은 그대로 남아요.
                  </div>

                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={isLoggingOut}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300 disabled:opacity-60"
                  >
                    <LogOutIcon className="h-4 w-4" />
                    {isLoggingOut ? "로그아웃 중..." : "로그아웃"}
                  </button>
                </>
              )}
            </SettingsSection>
          </div>
        )}
      </div>
    </div>
  );
}

// 묶음 안의 칸들은 원래 각자 카드 모양(테두리·둥근 모서리)이라, 묶음 큰 카드 안에서는 그 모양을 지우고
// 위쪽 얇은 구분선만 남긴다 — 칸 컴포넌트를 하나하나 고치지 않으려고 여기서 바로 아래 자식들에만 덮어쓴다.
// 마지막 칸은 큰 카드의 둥근 아래 모서리를 가리지 않게 아래쪽만 둥글게 둔다.
const SECTION_BODY_CLASS = [
  "flex flex-col",
  "[&>*]:rounded-none! [&>*:last-child]:rounded-b-xl!",
  "[&>*]:border-x-0! [&>*]:border-b-0! [&>*]:border-t!",
  "[&>*]:border-slate-100! dark:[&>*]:border-slate-800!",
].join(" ");

// 설정 화면의 묶음(프로필·알림·공부 계획·캘린더·화면·도움말·계정). 예전엔 카드가 구분 없이 한 줄로 이어져서
// 원하는 설정을 찾기 어려웠다 — 처음엔 묶음 제목만 보이고, 누르면 그 안의 카드가 펼쳐진다.
// 제목 줄을 카드 모양 버튼으로 만들어서 누를 수 있다는 게 보이게 했다.
// openForHashes: 알림 등에서 설정 안의 특정 칸(#calendar-import, #google-calendar)으로 들어오면 그 묶음은 펼친 채 시작한다
// (그래야 그 칸이 스스로 화면으로 내려올 수 있다). 설정 화면은 데이터를 불러온 뒤에 그려지므로 window를 바로 읽어도 된다.
function SettingsSection({
  title,
  openForHashes = [],
  children,
}: {
  title: string;
  openForHashes?: string[];
  children: React.ReactNode;
}) {
  const [openedByHash] = useState(() =>
    typeof window !== "undefined" && openForHashes.includes(window.location.hash.slice(1))
      ? window.location.hash.slice(1)
      : null
  );
  const [isOpen, setIsOpen] = useState(openedByHash !== null);

  // 링크로 들어와 펼친 경우 그 칸으로 내려간다(캘린더 가져오기 칸처럼 스스로 내려가는 칸도 있지만, 없는 칸도 있어서).
  useEffect(() => {
    if (openedByHash) document.getElementById(openedByHash)?.scrollIntoView({ block: "start" });
  }, [openedByHash]);
  return (
    <section className="rounded-xl border border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between px-4 py-3.5 text-left"
      >
        <span className="text-base font-bold text-slate-700 dark:text-slate-200">{title}</span>
        <ChevronRightIcon
          className={`h-5 w-5 text-slate-400 transition-transform dark:text-slate-500 ${isOpen ? "-rotate-90" : "rotate-90"}`}
        />
      </button>
      {isOpen && <div className={SECTION_BODY_CLASS}>{children}</div>}
    </section>
  );
}
