export type Friend = {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  streakDays: number;
  status: string;
  isStarred?: boolean;
  hasCheered: boolean;
};

export const FRIENDS: Friend[] = [
  {
    id: "tomorrow",
    name: "내일",
    initials: "내일",
    avatarColor: "bg-violet-400",
    streakDays: 15,
    status: "지금 집중 중",
    hasCheered: true,
  },
  {
    id: "junho",
    name: "이준호",
    initials: "준호",
    avatarColor: "bg-emerald-400",
    streakDays: 5,
    status: "아직 시작 전",
    hasCheered: false,
  },
  {
    id: "seoyeon",
    name: "박서연",
    initials: "서연",
    avatarColor: "bg-rose-400",
    streakDays: 30,
    status: "오늘 완료",
    isStarred: true,
    hasCheered: true,
  },
];

export const LIVE_FOCUS_FRIEND_ID = "tomorrow";
export const LIVE_FOCUS_DETAIL = "25분째 집중 중 · 과목명 비공개";

export const SHARED_GOAL = {
  title: "중간고사 함께 준비",
  withNames: "내일, 준호와",
  daysLeftLabel: "D-12",
};
