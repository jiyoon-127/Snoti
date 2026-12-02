import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedImageMediaType } from "@/lib/syllabus/extract";
import { extractTimetable } from "@/lib/timetable/extract";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE_MESSAGE } from "@/lib/syllabus/uploadLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

// 강의계획서 분석과 같은 기준 — Gemini 원본 오류(영어 JSON)를 사용자가 알아볼 수 있는 안내로 바꾼다.
function describeTimetableError(raw: string): string {
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return "지금 AI 사용량이 다 찼어요. 나중에 다시 시도하거나, 과목 화면에서 수업 시간을 직접 입력해주세요.";
  }
  if (/UNAVAILABLE|503|504|DEADLINE_EXCEEDED|high demand|overloaded|aborted|timed? ?out/i.test(raw)) {
    return "지금 AI 서버가 혼잡해요. 잠시 후 다시 시도해주세요.";
  }
  return "시간표를 읽지 못했어요. 잠시 후 다시 시도해주세요.";
}

// 시간표 캡처 한 장 → 과목별 수업 요일·시간 (/semester/timetable). 저장은 화면에서 사용자가 확인한 뒤에 한다.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요." }, { status: 401 });
  }

  const image = (await request.formData().catch(() => null))?.get("image");
  if (!(image instanceof File) || !isAllowedImageMediaType(image.type)) {
    return NextResponse.json({ error: "시간표 사진(이미지)을 올려주세요." }, { status: 400 });
  }
  if (image.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: UPLOAD_TOO_LARGE_MESSAGE }, { status: 400 });
  }

  try {
    const courses = await extractTimetable({
      base64: Buffer.from(await image.arrayBuffer()).toString("base64"),
      mediaType: image.type,
    });
    return NextResponse.json({ courses });
  } catch (error) {
    // 실패 이유를 버리면 원인을 알 수 없어서 서버 로그에 남긴다(이미지 내용은 남기지 않는다).
    const raw = error instanceof Error ? error.message : String(error);
    console.error("[Snoti] 시간표 읽기 실패:", raw.slice(0, 500));
    return NextResponse.json({ error: describeTimetableError(raw) }, { status: 502 });
  }
}
