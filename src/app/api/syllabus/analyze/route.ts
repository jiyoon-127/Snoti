import { NextResponse } from "next/server";
import { AI_MOCK_MODE } from "@/lib/gemini";
import { extractSyllabusCourse } from "@/lib/syllabus/extract";
import type { SyllabusCourse } from "@/lib/syllabus/schema";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILES = 10;
const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20MB

export type AnalyzedSyllabusCourse = {
  id: string;
  sourceFileName: string;
  status: "ok" | "error";
  data: SyllabusCourse;
  errorMessage?: string;
};

// Gemini 원본 에러 메시지는 영어 JSON 뭉치라 그대로 보여주면 사용자가 이해할 수 없다 —
// 자주 나오는 패턴만 한국어 안내 문구로 바꾼다.
function describeAnalysisError(raw: string): string {
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return "AI 사용량 한도를 초과했어요. 잠시 후(보통 1분 이내) 다시 시도해주세요.";
  }
  if (/UNAVAILABLE|503|high demand|overloaded/i.test(raw)) {
    return "지금 AI 서버가 혼잡해요. 잠시 후 다시 시도해주세요.";
  }
  return "강의계획서를 분석하지 못했어요. 잠시 후 다시 시도해주세요.";
}

const FALLBACK_COURSE: SyllabusCourse = {
  courseName: "확인 필요",
  professor: null,
  midtermDate: null,
  finalDate: null,
  assignments: [],
  gradeWeights: { midterm: 0, final: 0, assignment: 0, other: 0 },
  weightsConfident: false,
  meetings: [],
  meetingsConfident: false,
};

export async function POST(request: Request) {
  const formData = await request.formData();
  const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File);

  if (files.length === 0) {
    return NextResponse.json(
      { error: "업로드된 파일이 없어요." },
      { status: 400 }
    );
  }

  if (files.length > MAX_FILES) {
    return NextResponse.json(
      { error: `한 번에 최대 ${MAX_FILES}개까지 업로드할 수 있어요.` },
      { status: 400 }
    );
  }

  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: `${file.name} 파일이 너무 커요. (최대 20MB)` },
        { status: 400 }
      );
    }
  }

  const results = await Promise.all(
    files.map(async (file): Promise<AnalyzedSyllabusCourse> => {
      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const base64 = buffer.toString("base64");
        const mediaType = file.type || "application/pdf";
        const data = await extractSyllabusCourse({ base64, mediaType });
        return {
          id: crypto.randomUUID(),
          sourceFileName: file.name,
          status: "ok",
          data,
        };
      } catch (error) {
        const rawMessage = error instanceof Error ? error.message : String(error);
        return {
          id: crypto.randomUUID(),
          sourceFileName: file.name,
          status: "error",
          data: FALLBACK_COURSE,
          errorMessage: describeAnalysisError(rawMessage),
        };
      }
    })
  );

  return NextResponse.json({ courses: results, mockMode: AI_MOCK_MODE });
}
