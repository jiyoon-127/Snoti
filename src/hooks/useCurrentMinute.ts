"use client";

import { useEffect, useState } from "react";

// 매 분 정각에 갱신하고, 잠들었던 탭으로 돌아오면 즉시 실제 시각을 반영한다.
export function useCurrentMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      setNow(Date.now());
      timer = setTimeout(update, 60000 - Date.now() % 60000);
    }
    function onVisible() {
      if (document.visibilityState === "visible") update();
    }
    update();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
}
