// 개인정보 수집·이용 동의서 — 회원가입 화면(/signup)과, 회원가입 화면을 안 거치는 구글 로그인
// 사용자·기존 사용자용 동의 화면(/consent)에서 같은 문구를 쓴다.
// 동의 여부는 Supabase 로그인 계정 정보(user_metadata.privacy_consent)에 버전과 함께 남기고,
// proxy.ts가 동의 기록이 없거나 버전이 예전 것이면 /consent로 보낸다 — 문구를 크게 바꾸면
// CONSENT_VERSION을 올려서 모두에게 다시 동의를 받는다.
// ⚠️ 법률 검토를 거친 문구가 아니다. 파일럿 전에 팀·지도교수님과 확인하고 필요하면 고친다.
// v2(2026-11): 이용 기록에 "사용 선택 기록"(0043)을, 외부 전송에 Google Analytics를 추가해 다시 동의를 받는다.
// v3(2026-12): 외부 전송에 Google 캘린더 보내기(선택, 0053)와 Railway(강의계획서 문서 변환)를, 수집 항목에
// Google 캘린더 연결 정보를 추가해 다시 동의를 받는다. 이 문구는 /privacy(공개 개인정보처리방침)에도 그대로 나온다.
export const CONSENT_VERSION = "2026-12-pilot-v3";

export type PrivacyConsent = { version: string; agreedAt: string };

export function hasCurrentConsent(userMetadata: Record<string, unknown> | null | undefined): boolean {
  const consent = userMetadata?.privacy_consent as Partial<PrivacyConsent> | undefined;
  return consent?.version === CONSENT_VERSION;
}

export function newConsentRecord(): PrivacyConsent {
  return { version: CONSENT_VERSION, agreedAt: new Date().toISOString() };
}

export const CONSENT_SUMMARY = "만 14세 이상이며, 개인정보 수집·이용에 동의합니다";

export const CONSENT_SECTIONS: { title: string; body: string }[] = [
  {
    title: "수집하는 항목",
    body:
      "· 계정: 이메일, 이름(선택), 프로필 색\n" +
      "· 학습 정보: 학기 기간, 과목·강의계획서 내용, 과제·시험 일정, 공부 기록, 피로도 체크, 수면 시간\n" +
      "· 빠른 입력: 음성 녹음, 사진, 직접 입력한 문장\n" +
      "· 이용 기록: 앱을 연 날짜, 앱 오류 정보(오류 내용, 발생 화면, 시각, 기기 종류 — 입력하신 내용은 포함되지 않음)\n" +
      "· 사용 선택 기록: 일정을 다시 배치·옮기기·완료할 때 어떤 선택을 했는지(종류와 시각만 — 과제 이름 등 입력 내용은 포함되지 않음)\n" +
      "· 사용 통계: 본 화면 경로, 화면에 머문 시간, 스크롤, 기기·브라우저 종류\n" +
      "· Google 캘린더 연결(직접 연결한 경우만): Google 연결 정보(암호화해 저장)",
  },
  {
    title: "이용 목적",
    body:
      "· AI 학습 일정 만들기와 알림 등 Snoti 서비스 제공\n" +
      "· 파일럿 연구(수업 프로젝트)를 위한 사용 통계 분석과 서비스 개선 — 결과는 개인을 알아볼 수 없는 통계로만 씁니다",
  },
  {
    title: "외부 서비스로의 전송(처리 위탁)",
    body:
      "· Google(Gemini): 음성·사진·문장·강의계획서를 AI가 분석하도록 전송합니다\n" +
      "· Google(Analytics): 위 사용 통계를 집계합니다 — 화면 내용·입력 내용·이메일은 보내지 않습니다\n" +
      "· Google(캘린더): 직접 연결한 경우에만, Snoti 일정을 내 Google 캘린더의 'Snoti' 캘린더로 보냅니다 — 다른 Google 일정은 보지 않습니다\n" +
      "· Railway: 한글·워드·PPT 강의계획서를 PDF로 바꾸려고 잠깐 거쳐 갑니다 — 저장하지 않습니다\n" +
      "· Supabase: 데이터 저장\n" +
      "· Vercel: 앱 서버 운영",
  },
  {
    title: "보관 기간",
    body: "파일럿이 끝나면 지체 없이 삭제합니다. 그 전이라도 요청하시면 계정과 데이터를 삭제합니다.",
  },
  {
    title: "동의를 거부할 권리",
    body: "동의하지 않을 수 있지만, 위 정보 없이는 서비스를 제공할 수 없어 가입·이용이 어렵습니다.",
  },
];
