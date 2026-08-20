import { NextResponse } from "next/server";
import { AI_MOCK_MODE } from "@/lib/anthropic";
import { extractQuickTask } from "@/lib/quickadd/extract";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BASE64_LENGTH = 20 * 1024 * 1024 * 1.4; // base64는 원본보다 약 33% 커지므로 넉넉하게 잡음(최대 20MB 원본 기준)

export type AnalyzedQuickTask = {
  title: string;
  category: "course" | "club" | "appointment" | "other";
  courseNameGuess: string | null;
  courseId: string | null;
  dueAt: string | null; // ISO datetime, 항상 시간대(+09:00 등)가 포함됨
  estimatedMinutes: number | null;
  prefersSplit: boolean;
  mockMode: boolean;
};

// AI가 만든 dueAt에 시간대 표시가 없으면 한국 시간(KST)로 간주해서 +09:00을 붙인다.
function normalizeDueAt(dueAt: string | null): string | null {
  if (!dueAt) return null;
  return /[Zz]|[+-]\d{2}:\d{2}$/.test(dueAt) ? dueAt : `${dueAt}+09:00`;
}

// "완전 일치" 또는 "부분 포함" 정도로 단순하게 과목명을 대조한다.
function matchCourseId(
  courseNameGuess: string | null,
  courses: { id: string; name: string }[]
): string | null {
  if (!courseNameGuess) return null;
  const guess = courseNameGuess.trim();
  if (!guess) return null;

  const exact = courses.find((course) => course.name === guess);
  if (exact) return exact.id;

  const partial = courses.find(
    (course) => course.name.includes(guess) || guess.includes(course.name)
  );
  return partial?.id ?? null;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  const hasText = typeof body?.text === "string" && body.text.trim().length > 0;
  const hasImage = typeof body?.base64 === "string" && body.base64.length > 0;

  if (!body || (!hasText && !hasImage)) {
    return NextResponse.json(
      { error: "text 또는 base64 입력이 필요해요." },
      { status: 400 }
    );
  }

  if (hasImage && body.base64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      { error: "이미지 파일이 너무 커요. (최대 20MB)" },
      { status: 400 }
    );
  }

  try {
    const quickTask = hasText
      ? await extractQuickTask({ text: body.text })
      : await extractQuickTask({
          base64: body.base64,
          mediaType: typeof body.mediaType === "string" ? body.mediaType : "image/jpeg",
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
