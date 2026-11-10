"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  consumeTutorialReplay,
  dismissTutorial,
  hasSeenTutorial,
  TUTORIAL_STEPS,
  type TutorialStep,
} from "@/lib/tutorial";
import { TutorialSpotlight } from "./TutorialSpotlight";

type TutorialRun = { userId: string; steps: TutorialStep[]; index: number };

function HomeTutorial() {
  const [run, setRun] = useState<TutorialRun | null>(null);

  useEffect(() => {
    let cancelled = false;
    let sessionUserId: string | undefined;
    let observer: MutationObserver | undefined;
    // 저장된 세션 복원이 끝난 뒤 INITIAL_SESSION이 오므로 추가 인증 요청 없이 시작한다.
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      const userId = session?.user.id;
      // 같은 계정의 토큰 갱신은 진행 중인 안내나 로딩 대기를 초기화하지 않는다.
      if (sessionUserId === userId) return;
      sessionUserId = userId;
      observer?.disconnect();
      setRun(null);
      if (!userId) return;
      const replay = consumeTutorialReplay();
      if (!replay && hasSeenTutorial(userId)) return;

      function startWhenReady() {
        if (cancelled || !document.querySelector('[data-tutorial-ready="true"]')) return;
        // 오류 화면 등에서 없는 기능은 건너뛰고, 실제로 보이는 요소만 설명한다.
        const steps = TUTORIAL_STEPS.filter((step) => {
          const target = document.querySelector(`[data-tutorial="${step.target}"]`);
          return target && target.getClientRects().length > 0;
        });
        if (steps.length === 0) return;
        observer?.disconnect();
        setRun({ userId: userId!, steps, index: 0 });
      }

      observer = new MutationObserver(startWhenReady);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-tutorial-ready"] });
      startWhenReady();
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      subscription.unsubscribe();
    };
  }, []);

  const finish = useCallback(() => {
    if (run) dismissTutorial(run.userId);
    setRun(null);
  }, [run]);

  const next = useCallback(() => {
    if (!run) return;
    if (run.index === run.steps.length - 1) finish();
    else setRun({ ...run, index: run.index + 1 });
  }, [run, finish]);

  if (!run) return null;

  return (
    <TutorialSpotlight
      step={run.steps[run.index]}
      index={run.index}
      total={run.steps.length}
      onNext={next}
      onPrevious={() => setRun({ ...run, index: Math.max(0, run.index - 1) })}
      onSkip={finish}
    />
  );
}

export function AppTutorial() {
  const pathname = usePathname();
  return pathname === "/home" ? <HomeTutorial /> : null;
}
