"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";

// Google Analytics 4 — 화면별 조회·머문 시간·재방문 같은 사용 통계 리포트를 자동으로 만든다(파일럿 보조 자료).
// 개인정보를 줄이려고:
// - 로그인 후(개인정보 동의를 마친) 화면에만 붙인다 — (main) 레이아웃. 로그인·가입·관리자 화면에는 없다.
// - 주소 뒤의 값(?title=과제명 같은 쿼리)은 지우고 경로만 보낸다. 사용자 ID·이메일은 보내지 않는다.
// - 광고용 신호(Google signals, 광고 개인화)는 끈다.
// NEXT_PUBLIC_GA_ID(측정 ID, G-로 시작)가 없으면 아무것도 하지 않는다.
// GA 설정의 "향상된 측정 → 브라우저 기록 이벤트 기반 페이지 변경"은 꺼 둔다 — 켜 두면 GA가 쿼리가 붙은
// 주소로 페이지 조회를 한 번 더 보낸다. 페이지 조회는 아래에서 경로가 바뀔 때마다 직접 보낸다.
const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

function gtag(...args: unknown[]) {
  if (!window.gtag) {
    window.dataLayer = window.dataLayer ?? [];
    window.gtag = function () {
      // gtag.js는 arguments 객체 그대로를 받아야 한다(배열로 바꾸면 인식하지 못한다).
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
  }
  window.gtag(...args);
}

export function AnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!GA_ID || !pathname) return;
    const pageLocation = `${window.location.origin}${pathname}`;
    // 이후 스크롤 등 자동 이벤트도 쿼리 없는 주소로 기록되게 먼저 바꿔 둔다.
    gtag("set", { page_location: pageLocation });
    gtag("event", "page_view", { page_location: pageLocation, page_path: pathname });
  }, [pathname]);

  if (!GA_ID) return null;
  return <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />;
}
