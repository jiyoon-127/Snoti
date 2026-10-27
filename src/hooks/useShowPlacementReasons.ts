"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { loadExperimentGroup, type ExperimentGroup } from "@/lib/supabase/pilot";

// 한 번 불러온 실험 그룹은 화면을 옮겨 다녀도 다시 묻지 않게 모듈 단위로 기억해둔다.
let cachedGroup: Promise<ExperimentGroup> | null = null;

// 파일럿 A/B 실험(작업 명세서 #25): "배치 이유"를 보여줄지 여부. 'reasons_hidden' 그룹이면 AI가
// 왜 그 시간에 넣었는지를 감추고 결과(시간)만 보여준다. 그룹을 불러오는 동안에는 숨겨둔다 —
// 숨김 그룹에게 이유가 잠깐 번쩍 보이면 실험이 오염되기 때문.
export function useShowPlacementReasons(): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    cachedGroup ??= loadExperimentGroup(createClient()).catch(() => "reasons_shown" as const);
    cachedGroup.then((group) => {
      if (!cancelled) setShow(group === "reasons_shown");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return show;
}
