"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { recordAppVisit } from "@/lib/supabase/pilot";

// 메인 화면 어디로 들어오든 하루 한 번 접속 기록을 남긴다(2주차 재방문율 지표용). 화면엔 아무것도 그리지 않는다.
export function VisitTracker() {
  useEffect(() => {
    recordAppVisit(createClient()).catch(() => {});
  }, []);

  return null;
}
