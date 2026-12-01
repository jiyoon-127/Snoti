// 강의계획서 변환(작업명세서 #27) — 변환 서버(converter/)가 PDF로 바꿔주는 파일 종류.
// 변환 서버가 꺼져 있거나 실패하면: .docx/.pptx는 예전처럼 글자만 뽑아 분석하고(extract.ts),
// 나머지(한글·옛 오피스 형식)는 Snoti가 직접 읽을 수 없어서 "PDF로 저장해서 올려주세요"라고 안내한다.
export const CONVERTIBLE_EXTENSIONS = [".hwp", ".hwpx", ".doc", ".docx", ".ppt", ".pptx"] as const;
const READABLE_WITHOUT_CONVERSION = [".docx", ".pptx"];

export const CONVERSION_REQUIRED_MESSAGE = "한글(.hwp)·옛 형식(.doc/.ppt) 파일은 PDF로 저장해서 올려주세요.";

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

export function isConvertible(name: string): boolean {
  return (CONVERTIBLE_EXTENSIONS as readonly string[]).includes(fileExtension(name));
}

// 변환 없이는 분석할 수 없는 파일인지
export function requiresConversion(name: string): boolean {
  return isConvertible(name) && !READABLE_WITHOUT_CONVERSION.includes(fileExtension(name));
}
