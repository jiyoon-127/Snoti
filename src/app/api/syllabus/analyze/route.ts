import { NextResponse } from "next/server";
import { AI_MOCK_MODE } from "@/lib/anthropic";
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

const FALLBACK_COURSE: SyllabusCourse = {
  courseName: "확인 필요",
  professor: null,
  midtermDate: null,
  finalDate: null,
  assignments: [],
  gradeWeights: { midterm: 0, final: 0, assignment: 0 },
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
        return {
          id: crypto.randomUUID(),
          sourceFileName: file.name,
          status: "error",
          data: FALLBACK_COURSE,
          errorMessage:
            error instanceof Error ? error.message : "분석 중 오류가 발생했어요.",
        };
      }
    })
  );

  return NextResponse.json({ courses: results, mockMode: AI_MOCK_MODE });
}
