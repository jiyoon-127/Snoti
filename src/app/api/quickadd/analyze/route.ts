import { NextResponse } from "next/server";
import { AI_MOCK_MODE } from "@/lib/gemini";
import { extractQuickTask } from "@/lib/quickadd/extract";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BASE64_LENGTH = 20 * 1024 * 1024 * 1.4; // base64는 원본보다 약 33% 커지므로 넉넉하게 잡음(최대 20MB 원본 기준)
const MAX_IMAGES = 5; // 한 할 일에 사진 여러 장(칠판 여러 각도, 공지 여러 페이지 등) — 너무 많아지면 토큰 낭비라 상한을 둠

export type AnalyzedQuickTask = {
  title: string;
  category: "course" | "club" | "appointment" | "other";
  courseNameGuess: string | null;
  courseId: string | null;
  dueAt: string | null; // ISO datetime, 항상 시간대(+09:00 등)가 포함됨
  estimatedMinutes: number | null;
  prefersSplit: boolean;
  // "수행 방식"에서 "배치 안 함"을 고른 경우에만 true — AI 분석(음성/사진)은 이 값을 모르니 항상
  // undefined/false이고, 사용자가 직접 입력/수정 화면(ManualInputPanel)에서만 켤 수 있다.
  skipPlacement?: boolean;
  mockMode: boolean;
};

// AI가 만든 dueAt에 시간대 표시가 없으면 한국 시간(KST)로 간주해서 +09:00을 붙인다.
function normalizeDueAt(dueAt: string | null): string | null {
  if (!dueAt) return null;
  return /[Zz]|[+-]\d{2}:\d{2}$/.test(dueAt) ? dueAt : `${dueAt}+09:00`;
}

// 음성 인식이 "신호및시스템"을 "신호 및 시스템"처럼 띄어 쓰거나 붙여 쓰는 걸 자주 틀려서,
// 공백을 다 지우고 비교해야 "완전 일치"가 실제로 걸린다(원래는 공백이 하나만 달라도 안 걸렸음).
function normalizeForMatch(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

// "완전 일치" 또는 "부분 포함" 정도로 단순하게 과목명을 대조한다.
function matchCourseId(
  courseNameGuess: string | null,
  courses: { id: string; name: string }[]
): string | null {
  if (!courseNameGuess) return null;
  const guess = normalizeForMatch(courseNameGuess.trim());
  if (!guess) return null;

  const exact = courses.find((course) => normalizeForMatch(course.name) === guess);
  if (exact) return exact.id;

  const partial = courses.find((course) => {
    const name = normalizeForMatch(course.name);
    return name.includes(guess) || guess.includes(name);
  });
  return partial?.id ?? null;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  const hasText = typeof body?.text === "string" && body.text.trim().length > 0;
  const images: { base64: string; mediaType: string }[] = Array.isArray(body?.images)
    ? body.images
    : [];
  const hasImages = images.length > 0;

  if (!body || (!hasText && !hasImages)) {
    return NextResponse.json(
      { error: "text 또는 images 입력이 필요해요." },
      { status: 400 }
    );
  }

  if (images.length > MAX_IMAGES) {
    return NextResponse.json(
      { error: `사진은 한 번에 최대 ${MAX_IMAGES}장까지 보낼 수 있어요.` },
      { status: 400 }
    );
  }

  for (const image of images) {
    if (typeof image.base64 !== "string" || image.base64.length === 0) {
      return NextResponse.json({ error: "잘못된 이미지 데이터예요." }, { status: 400 });
    }
    if (image.base64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json(
        { error: "이미지 파일이 너무 커요. (최대 20MB)" },
        { status: 400 }
      );
    }
  }

  try {
    const quickTask = hasText
      ? await extractQuickTask({ text: body.text })
      : await extractQuickTask({
          images: images.map((image) => ({
            base64: image.base64,
            mediaType: typeof image.mediaType === "string" ? image.mediaType : "image/jpeg",
          })),
        });

    const supabase = await createClient();
    const { data: courses } = await supabase.from("courses").select("id, name");

    const result: AnalyzedQuickTask = {
      title: quickTask.title,
      category: quickTask.category,
      courseNameGuess: quickTask.courseNameGuess,
      courseId: matchCourseId(quickTask.courseNameGuess, courses ?? []),
      dueAt: normalizeDueAt(quickTask.dueAt),
      estimatedMinutes: quickTask.estimatedMinutes,
      prefersSplit: quickTask.prefersSplit,
      mockMode: AI_MOCK_MODE,
    };

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "분석 중 오류가 발생했어요." },
      { status: 500 }
    );
  }
}
