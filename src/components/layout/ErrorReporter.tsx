"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/errorReporting";

// 화면 코드에서 미처 잡지 못한 오류(예상 못 한 버그, 처리 안 된 실패한 요청)를 앱 전체에서 듣고
// 기록한다. 음성 분석 실패처럼 화면이 직접 잡아서 안내하는 오류는 각 화면에서 따로 기록한다.
// 화면엔 아무것도 그리지 않는다 (VisitTracker와 같은 방식).
export function ErrorReporter() {
  useEffect(() => {
    function handleError(event: ErrorEvent) {
      reportClientError("window", event.error ?? event.message);
    }
    function handleRejection(event: PromiseRejectionEvent) {
      reportClientError("promise", event.reason);
    }
    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return null;
}
