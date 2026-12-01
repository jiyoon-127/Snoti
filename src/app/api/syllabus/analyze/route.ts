import { NextResponse } from "next/server";
import { AI_MOCK_MODE } from "@/lib/gemini";
import { extractSyllabusCourse } from "@/lib/syllabus/extract";
import type { SyllabusCourse } from "@/lib/syllabus/schema";
import { CONVERSION_REQUIRED_MESSAGE, requiresConversion } from "@/lib/syllabus/convertible";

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
    // 무료 요금제의 하루 한도일 수 있어 "1분 뒤"라고 약속하지 않는다 — 기다리지 않아도 되는 길을 알려준다.
    return "지금 AI 사용량이 다 찼어요. 나중에 다시 시도하거나, 학기 설정에서 과목을 직접 입력해주세요.";
  }
  if (/UNAVAILABLE|503|high demand|overloaded|aborted|timed? ?out/i.test(raw)) {
    return "지금 AI 서버가 혼잡해요. 잠시 후 다시 시도해주세요.";
  }
  return "강의계획서를 분석하지 못했어요. 잠시 후 다시 시도해주세요.";
}

// 무료 요금제의 분당 호출 한도에 걸리지 않게, 한꺼번에 보내지 않고 동시에 이만큼씩만 분석한다.
const MAX_CONCURRENT_ANALYSES = 3;

async function mapWithLimit<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await work(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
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

  // groupSizes: 종이 강의계획서를 여러 장 사진으로 찍어 올린 경우, 그 사진들이 "같은 과목"이라는
  // 걸 서버에 알려주는 값 — files를 앞에서부터 이 크기만큼씩 잘라서 한 그룹(=한 과목)으로 묶는다.
  // 안 보내면(예: 예전 클라이언트 호환) 파일 하나당 그룹 하나로 취급한다.
  const groupSizesRaw = formData.get("groupSizes");
  let groupSizes: number[];
  try {
    groupSizes = groupSizesRaw ? JSON.parse(String(groupSizesRaw)) : files.map(() => 1);
  } catch {
    return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }

  const isValidGroupSizes =
    Array.isArray(groupSizes) &&
    groupSizes.every((size) => Number.isInteger(size) && size > 0) &&
    groupSizes.reduce((sum, size) => sum + size, 0) === files.length;
  if (!isValidGroupSizes) {
    return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }

  const fileGroups: File[][] = [];
  let cursor = 0;
  for (const size of groupSizes) {
    fileGroups.push(files.slice(cursor, cursor + size));
    cursor += size;
  }

  const results = await mapWithLimit(
    fileGroups,
    MAX_CONCURRENT_ANALYSES,
    async (group): Promise<AnalyzedSyllabusCourse> => {
      const sourceFileName = group.map((file) => file.name).join(", ");
      // 한글 파일 등은 브라우저가 종류를 비워 보내서 아래에서 PDF로 잘못 넘어간다 — 변환 안 된 채 오면 바로 안내한다.
      if (group.some((file) => requiresConversion(file.name))) {
        return {
          id: crypto.randomUUID(),
          sourceFileName,
          status: "error",
          data: FALLBACK_COURSE,
          errorMessage: CONVERSION_REQUIRED_MESSAGE,
        };
      }
      try {
        const groupFiles = await Promise.all(
          group.map(async (file) => {
            const buffer = Buffer.from(await file.arrayBuffer());
            return { base64: buffer.toString("base64"), mediaType: file.type || "application/pdf" };
          })
        );
        const data = await extractSyllabusCourse({ files: groupFiles });
        return {
          id: crypto.randomUUID(),
          sourceFileName,
          status: "ok",
          data,
        };
      } catch (error) {
        const rawMessage = error instanceof Error ? error.message : String(error);
        return {
          id: crypto.randomUUID(),
          sourceFileName,
          status: "error",
          data: FALLBACK_COURSE,
          errorMessage: describeAnalysisError(rawMessage),
        };
      }
    }
  );

  return NextResponse.json({ courses: results, mockMode: AI_MOCK_MODE });
}
