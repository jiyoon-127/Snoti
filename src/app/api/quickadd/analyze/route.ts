import { NextResponse } from "next/server";
import type { QuickTask } from "@/lib/quickadd/schema";
import { AI_MOCK_MODE } from "@/lib/gemini";
import { extractQuickTask } from "@/lib/quickadd/extract";
import { createClient } from "@/lib/supabase/server";
import { matchCourseIdByName } from "@/lib/scheduling/courseNameMatch";

export const runtime = "nodejs";
export const maxDuration = 35;

const MAX_BASE64_LENGTH = 20 * 1024 * 1024 * 1.4; // base64는 원본보다 약 33% 커지므로 넉넉하게 잡음(최대 20MB 원본 기준)
// 녹음은 화면에서 최대 30초로 끊는다 — 30초 opus/aac는 수백 KB라 5MB면 넉넉하다.
const MAX_AUDIO_BASE64_LENGTH = 5 * 1024 * 1024 * 1.4;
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
  // 음성으로 입력했을 때만 — AI가 녹음에서 받아쓴 문장 ("이렇게 들었어요" 표시용).
  transcript?: string;
  mockMode: boolean;
  // 한 번에 여러 개를 말했을 때 나머지 할 일 — 화면에서 하나씩 확인한다.
  otherTasks?: AnalyzedQuickTask[];
};

// AI가 만든 dueAt에 시간대 표시가 없으면 한국 시간(KST)로 간주해서 +09:00을 붙인다.
function normalizeDueAt(dueAt: string | null): string | null {
  if (!dueAt) return null;
  return /[Zz]|[+-]\d{2}:\d{2}$/.test(dueAt) ? dueAt : `${dueAt}+09:00`;
}


export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  const hasText = typeof body?.text === "string" && body.text.trim().length > 0;
  const images: { base64: string; mediaType: string }[] = Array.isArray(body?.images)
    ? body.images
    : [];
  const hasImages = images.length > 0;
  // 음성은 녹음 파일(audio)을 그대로 받는다 — 브라우저 음성 인식 대신 Gemini가 과목 목록을 알고
  // 직접 받아써서 전공 과목명을 훨씬 잘 알아듣는다 (VoiceInputPanel).
  const audio: { base64: string; mediaType: string } | null =
    body?.audio && typeof body.audio.base64 === "string" && typeof body.audio.mediaType === "string"
      ? body.audio
      : null;
  const hasAudio = Boolean(audio && audio.base64.length > 0);

  if (!body || (!hasText && !hasImages && !hasAudio)) {
    return NextResponse.json(
      { error: "text, images, audio 중 하나는 입력이 필요해요." },
      { status: 400 }
    );
  }

  if (audio && audio.base64.length > MAX_AUDIO_BASE64_LENGTH) {
    return NextResponse.json({ error: "녹음이 너무 길어요. 짧게 다시 말씀해주세요." }, { status: 400 });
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
    // 과목 목록을 먼저 불러와서 AI에게 힌트로 같이 준다 — 받아쓰기·줄임말을 목록 속 정확한
    // 과목명으로 맞추게 해서, 아래 matchCourseIdByName이 실제로 걸리게 하려는 것.
    const supabase = await createClient();
    const { data: courses } = await supabase.from("courses").select("id, name");
    const courseNames = (courses ?? []).map((course) => course.name);

    const quickTask = audio && hasAudio
      ? await extractQuickTask({ audio: { base64: audio.base64, mediaType: audio.mediaType } }, courseNames)
      : hasText
        ? await extractQuickTask({ text: body.text }, courseNames)
        : await extractQuickTask(
            {
              images: images.map((image) => ({
                base64: image.base64,
                mediaType: typeof image.mediaType === "string" ? image.mediaType : "image/jpeg",
              })),
            },
            courseNames
          );

    const toAnalyzed = (task: QuickTask): AnalyzedQuickTask => ({
      title: task.title,
      category: task.category,
      courseNameGuess: task.courseNameGuess,
      courseId: matchCourseIdByName(task.courseNameGuess, courses ?? []),
      dueAt: normalizeDueAt(task.dueAt),
      estimatedMinutes: task.estimatedMinutes,
      prefersSplit: task.prefersSplit,
      mockMode: AI_MOCK_MODE,
    });

    const result: AnalyzedQuickTask = {
      ...toAnalyzed(quickTask),
      transcript: quickTask.transcript,
      otherTasks: (quickTask.otherTasks ?? []).map(toAnalyzed),
    };

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // 모든 모델이 붐비거나(503) 무료 요금제 한도를 넘거나(429) 응답이 너무 느리면 영어 에러가 통째로 온다.
    // 하루 한도일 수도 있어 "1분 뒤"라고 약속하지 않고, 기다리지 않아도 되는 길을 알려준다.
    if (/RESOURCE_EXHAUSTED|"code":429|UNAVAILABLE|"code":503|"code":404|aborted|timed? ?out/i.test(message)) {
      return NextResponse.json(
        { error: "지금 AI를 쓸 수 없어요. 조금 뒤에 다시 시도하거나 \"직접 입력\"으로 넣어주세요." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: message || "분석 중 오류가 발생했어요." }, { status: 500 });
  }
}
