import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";
import type { PreferredWindow, SleepSchedule } from "@/lib/scheduling/placeStudyBlocks";

type TypedClient = SupabaseClient<Database>;

export type Profile = {
  displayName: string;
  friendCode: string;
  preferredWindows: PreferredWindow[];
  preferredDailyMaxMinutes: number | null;
  preferredClassDurationMinutes: number;
  // 한 번도 고른 적 없으면 null — 화면에서는 DEFAULT_AVATAR_COLOR(회색)로 보여준다.
  avatarColor: string | null;
  // 취침/기상 시각("HH:mm") — 입력 안 했으면 둘 다 null이고, AI 배치는 08:00~23:00 고정 범위를 쓴다.
  sleep: SleepSchedule;
};

// 하루 최대 공부 배치량 — 설정(또는 학기 설정)의 "하루 최대 공부 시간"/학습 강도. 안 정했으면 3시간.
// 예전엔 학기 전체 배치·시험 계획만 이 값을 쓰고, 빠른 입력·재배치·공부 시간 잡기는 3시간 고정이었다.
export const DEFAULT_DAILY_MAX_MINUTES = 180;

export function dailyMaxMinutesOf(profile: Pick<Profile, "preferredDailyMaxMinutes"> | null | undefined): number {
  return profile?.preferredDailyMaxMinutes ?? DEFAULT_DAILY_MAX_MINUTES;
}

// 신규 사용자 생성 시 handle_new_user 트리거가 profiles 행을 자동으로 만들어주므로
// (0001_init.sql), 여기서는 이미 있는 행을 읽기만 하면 된다.
export async function loadProfile(supabase: TypedClient): Promise<Profile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "display_name, friend_code, preferred_study_windows, preferred_daily_max_minutes, preferred_class_duration_minutes, avatar_color, bedtime, wake_time"
    )
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) return null;

  return {
    displayName: data.display_name,
    friendCode: data.friend_code,
    preferredWindows: Array.isArray(data.preferred_study_windows)
      ? (data.preferred_study_windows as unknown as PreferredWindow[])
      : [],
    preferredDailyMaxMinutes: data.preferred_daily_max_minutes,
    preferredClassDurationMinutes: data.preferred_class_duration_minutes,
    avatarColor: data.avatar_color,
    sleep: { bedtime: data.bedtime, wakeTime: data.wake_time },
  };
}

export async function updateAvatarColor(supabase: TypedClient, avatarColor: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_color: avatarColor })
    .eq("id", user.id);

  if (error) {
    throw new Error(error.message);
  }
}

// 수업 시간을 저장할 때마다(ClassMeetingsField 사용처들) 호출해서, "다음에 새 수업 시간을
// 추가하면 자동으로 채워줄 기본 길이"를 사용자가 방금 설정한 길이로 갱신한다. 부가 기능이라
// 실패해도 화면엔 에러를 안 띄우고 조용히 넘어간다(호출하는 쪽에서 catch).
export async function updatePreferredClassDurationMinutes(
  supabase: TypedClient,
  minutes: number
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({ preferred_class_duration_minutes: minutes })
    .eq("id", user.id);

  if (error) {
    throw new Error(error.message);
  }
}

export async function updateDisplayName(
  supabase: TypedClient,
  displayName: string
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName })
    .eq("id", user.id);

  if (error) {
    throw new Error(error.message);
  }
}

export async function updatePreferences(
  supabase: TypedClient,
  preferences: { preferredWindows: PreferredWindow[]; preferredDailyMaxMinutes: number | null }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      preferred_study_windows: preferences.preferredWindows as unknown as Json,
      preferred_daily_max_minutes: preferences.preferredDailyMaxMinutes,
    })
    .eq("id", user.id);

  if (error) {
    throw new Error(error.message);
  }
}

// 수면 시간 저장 (설정 화면). 둘 다 null이면 "모름"으로 되돌려 고정 탐색 범위를 쓰게 한다.
export async function updateSleepSchedule(supabase: TypedClient, sleep: SleepSchedule): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({ bedtime: sleep.bedtime, wake_time: sleep.wakeTime })
    .eq("id", user.id);

  if (error) {
    throw new Error(error.message);
  }
}
