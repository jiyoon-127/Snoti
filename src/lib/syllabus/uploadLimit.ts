// 강의계획서 업로드 크기 한도 — Vercel 서버 함수는 요청 하나에 약 4.5MB까지만 받는다(넘으면 우리 코드에 닿기 전에
// 413으로 끊겨서 "분석 요청이 실패했어요" 같은 모호한 오류만 보였다). 보낼 때 붙는 포장 정보만큼 여유를 두고 4MB로 잡는다.
// 한 번의 분석 요청에 파일이 모두 함께 가므로 "합계" 기준이다.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const UPLOAD_TOO_LARGE_MESSAGE =
  "파일이 너무 커요(합계 최대 4MB). PDF를 압축하거나 필요한 페이지만 나눠서 올려주세요.";

export function totalBytes(files: File[]): number {
  return files.reduce((sum, file) => sum + file.size, 0);
}
