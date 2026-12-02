import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedImageMediaType } from "@/lib/syllabus/extract";
import { extractTimetable } from "@/lib/timetable/extract";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE_MESSAGE } from "@/lib/syllabus/uploadLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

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
  } catch {
    return NextResponse.json({ error: "시간표를 읽지 못했어요. 잠시 후 다시 시도해주세요." }, { status: 502 });
  }
}
