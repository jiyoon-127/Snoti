// 로그인 없이 호출되는 서버 전용 주소(예약 작업, Database Webhook)를 지키는 비밀번호 검사.
// 비밀번호가 설정되어 있지 않으면 거부한다 — 예전엔 설정이 없을 때 검사를 건너뛰어서, 환경변수 하나가
// 빠지면 주소만 아는 누구나 알림 발송을 실행할 수 있었다.
export function isValidSecret(provided: string | null, expected: string | undefined): boolean {
  return Boolean(expected) && provided === expected;
}

// Vercel Cron과 Supabase pg_cron은 `Authorization: Bearer <CRON_SECRET>` 헤더로 호출한다.
export function isCronRequest(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  return isValidSecret(request.headers.get("authorization"), expected ? `Bearer ${expected}` : undefined);
}
