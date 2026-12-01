"use client";

import { usePathname, useRouter } from "next/navigation";
import { FloatingActionButton } from "@/components/ui/FloatingActionButton";
import { PlusIcon } from "@/components/ui/icons";

const QUICK_ADD_ROUTE = "/ai";

// "홈" 탭(대시보드)과 "캘린더" 탭(/home/calendar — 일정을 보다가 바로 추가하는 게 자연스러워서)에서만
// 보여준다 — 다른 탭(학기/리포트 등)에서까지 떠 있으면 그 탭 고유의 할 일(과목 추가 등)과 헷갈린다는
// 피드백. 집중 모드(/focus)는 bottomNav 기준으로는 "홈" 탭에 속하지만, 몰입 중엔 "+"가 방해만 되니
// 따로 빼서 숨긴다. 리포트의 '친구' 칸에는 이 자리에 "빠른 추가"가 아니라 "친구 추가" 버튼이 따로
// 있다(FriendsPage 참고).
export function GlobalFab() {
  const pathname = usePathname();
  const router = useRouter();

  const isHomeTab = pathname.startsWith("/home");
  const isFocusMode = pathname.startsWith("/focus");
  if (!isHomeTab || isFocusMode) return null;

  return (
    <FloatingActionButton onClick={() => router.push(QUICK_ADD_ROUTE)} label="빠른 추가" tutorialTarget="quick-add">
      <PlusIcon className="h-6 w-6" />
    </FloatingActionButton>
  );
}
