import { Type, type Schema, type Part } from "@google/genai";
import mammoth from "mammoth";
import JSZip from "jszip";
import { AI_MOCK_MODE, generateContentWithRetry, AI_MODEL } from "@/lib/gemini";
import { SyllabusCourseSchema, type SyllabusCourse } from "@/lib/syllabus/schema";
import { pickMockSyllabusCourse } from "@/lib/syllabus/mockData";
import { mergeRetriedFields, reviewSyllabusCourse } from "@/lib/syllabus/review";

// 문서가 커서 빠른 입력보다 오래 기다린다 — 라우트 제한 시간(60초) 안에 세 모델을 다 시도할 수 있게 잡았다.
const ATTEMPT_TIMEOUTS_MS = [28000, 14000, 14000];
// "틀린 부분만 다시 묻기"는 첫 추출부터 이 시간 안에 끝나야 한다(라우트 60초 제한에 여유를 둠).
// 남은 시간이 MIN_RETRY_MS보다 적으면 다시 묻지 않고, 한 번 시도에 최대 RETRY_ATTEMPT_MAX_MS를 쓴다.
const RETRY_BUDGET_MS = 52000;
const MIN_RETRY_MS = 10000; // Gemini 서버가 받는 최소 제한 시간
const RETRY_ATTEMPT_MAX_MS = 20000;

const SYSTEM_PROMPT = `당신은 한국 대학교 강의계획서(Syllabus)에서 구조화된 정보를 추출하는 도우미입니다.
주어진 문서(PDF 또는 사진)를 읽고 과목명, 교수명, 중간/기말고사 날짜, 과제 목록, 평가 비율, 수업 요일과 시간을 추출하세요.

규칙:
- 날짜는 반드시 ISO 8601(YYYY-MM-DD) 형식으로 변환하세요. 연도가 명시되지 않았다면 문서에 적힌 학기(예: "2026년 1학기", "2026-1")를 기준으로 추정하세요.
- 수업 요일과 시작/종료 시각도 문서에서 찾아 meetings에 채우세요. 한 과목이 주 여러 회 수업이면 meetings 배열에 각각 넣으세요.
- 문서에 없거나 불확실한 정보는 추측해서 지어내지 말고 null, 0, 또는 빈 배열로 표시하고, 해당 confident 필드를 false로 설정하세요.
- 평가 비율의 네 항목(중간/기말/과제/기타)의 합이 100을 넘지 않도록 하세요. 출석·수업 참여처럼 마감이 있는 "과제"로 보기 애매한 항목은 assignment가 아니라 other에 넣으세요.
- 이 문서가 강의계획서가 아니거나 내용을 거의 읽을 수 없다면, courseName에 "확인 필요"라고 쓰고 나머지 필드는 비워두거나 0/빈 배열로 채우고 weightsConfident와 meetingsConfident는 false로 설정하세요.`;

// Gemini의 responseSchema는 Zod가 아니라 이 OpenAPI 서브셋 형식을 따로 받는다 —
// SyllabusCourseSchema(zod)와 필드가 정확히 같은 모양으로 손으로 맞춰뒀다.
const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    courseName: { type: Type.STRING, description: "과목명 (한국어 원문 그대로)" },
    professor: { type: Type.STRING, nullable: true, description: "교수명. 문서에 없으면 null" },
    midtermDate: {
      type: Type.STRING,
      nullable: true,
      description: "중간고사 날짜, ISO 8601(YYYY-MM-DD). 없으면 null",
    },
    finalDate: {
      type: Type.STRING,
      nullable: true,
      description: "기말고사 날짜, ISO 8601(YYYY-MM-DD). 없으면 null",
    },
    assignments: {
      type: Type.ARRAY,
      description: "과제, 퀴즈, 발표, 프로젝트 등 평가 요소 목록",
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: "과제·퀴즈·발표 등의 이름" },
          dueDate: {
            type: Type.STRING,
            nullable: true,
            description: "마감일, ISO 8601(YYYY-MM-DD). 불명확하면 null",
          },
        },
        required: ["title", "dueDate"],
      },
    },
    gradeWeights: {
      type: Type.OBJECT,
      properties: {
        midterm: { type: Type.NUMBER, description: "중간고사 반영 비율(%). 없으면 0" },
        final: { type: Type.NUMBER, description: "기말고사 반영 비율(%). 없으면 0" },
        assignment: {
          type: Type.NUMBER,
          description: "과제·퀴즈·발표·프로젝트 등 마감이 있는 과제성 평가 항목의 합산 비율(%)",
        },
        other: {
          type: Type.NUMBER,
          description: "출석·수업 참여 등 과제가 아닌 나머지 평가 항목의 합산 비율(%). 없으면 0",
        },
      },
      required: ["midterm", "final", "assignment", "other"],
    },
    weightsConfident: {
      type: Type.BOOLEAN,
      description: "평가 비율을 문서에서 명확히 확인했으면 true, 불확실하면 false",
    },
    meetings: {
      type: Type.ARRAY,
      description: "매주 반복되는 수업 시간. 불확실하면 빈 배열",
      items: {
        type: Type.OBJECT,
        properties: {
          weekday: { type: Type.INTEGER, description: "요일. 0=일 1=월 ... 6=토" },
          startTime: { type: Type.STRING, description: "수업 시작 시각, HH:mm (24시간제)" },
          endTime: { type: Type.STRING, description: "수업 종료 시각, HH:mm (24시간제)" },
        },
        required: ["weekday", "startTime", "endTime"],
      },
    },
    meetingsConfident: {
      type: Type.BOOLEAN,
      description: "수업 시간을 문서에서 명확히 확인했으면 true, 아니면 false",
    },
  },
  required: [
    "courseName",
    "professor",
    "midtermDate",
    "finalDate",
    "assignments",
    "gradeWeights",
    "weightsConfident",
    "meetings",
    "meetingsConfident",
  ],
};

export const ALLOWED_IMAGE_MEDIA_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
] as const;

type AllowedImageMediaType = (typeof ALLOWED_IMAGE_MEDIA_TYPES)[number];

export function isAllowedImageMediaType(value: string): value is AllowedImageMediaType {
  return (ALLOWED_IMAGE_MEDIA_TYPES as readonly string[]).includes(value);
}

// .docx, .pptx — Gemini가 오피스 문서를 파일 그대로 읽는 기능은 없어서, 서버에서 먼저 텍스트를
// 추출해(docx는 mammoth, pptx는 슬라이드 XML에서 직접) 프롬프트에 텍스트로 넣는다. 실라버스가
// 슬라이드 1~2장짜리 PPT로만 있는 과목(워드/PDF본이 없는 경우)도 올릴 수 있게 추가했다. .hwp는
// 신뢰할 만한 무료 파서가 마땅치 않아 이번 라운드에서는 지원하지 않는다 (업로드 화면에서 PDF
// 변환 안내로 대신함).
export const ALLOWED_DOCUMENT_MEDIA_TYPES = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", // .pptx
] as const;

type AllowedDocumentMediaType = (typeof ALLOWED_DOCUMENT_MEDIA_TYPES)[number];

export function isAllowedDocumentMediaType(value: string): value is AllowedDocumentMediaType {
  return (ALLOWED_DOCUMENT_MEDIA_TYPES as readonly string[]).includes(value);
}

const XML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

function decodeXmlEntities(value: string): string {
  return value.replace(/&amp;|&lt;|&gt;|&quot;|&apos;/g, (match) => XML_ENTITIES[match]);
}

// .pptx는 사실 슬라이드별 XML 파일을 담은 zip 압축일 뿐이라(ppt/slides/slideN.xml), Gemini에
// 통째로 넘기는 대신 jszip으로 열어서 각 슬라이드의 텍스트(<a:t> 텍스트 런)만 뽑아낸다. 슬라이드는
// 보통 "중간고사: 10/20" 처럼 짧은 줄글이라, [슬라이드 N] 구분을 붙여줘야 어느 슬라이드 내용인지
// AI가 맥락을 잃지 않는다.
async function extractPptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml$/)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml$/)?.[1] ?? 0);
      return numA - numB;
    });

  const slideTexts = await Promise.all(
    slideFiles.map(async (name, index) => {
      const xml = await zip.files[name].async("text");
      const textRuns = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((match) =>
        decodeXmlEntities(match[1])
      );
      return `[슬라이드 ${index + 1}]\n${textRuns.join("\n")}`;
    })
  );

  return slideTexts.join("\n\n");
}

// files가 여러 장이면(예: 종이 강의계획서를 페이지별로 나눠 찍은 사진들) 전부 같은 강의계획서의
// 페이지로 보고 한 번의 요청에 같이 넣어서 하나의 과목 결과로 합쳐 추출한다.
export async function extractSyllabusCourse({
  files,
}: {
  files: { base64: string; mediaType: string }[];
}): Promise<SyllabusCourse> {
  if (AI_MOCK_MODE) {
    return pickMockSyllabusCourse();
  }

  const contentParts: Part[] = [];
  for (const { base64, mediaType } of files) {
    const isSupported =
      mediaType === "application/pdf" ||
      isAllowedImageMediaType(mediaType) ||
      isAllowedDocumentMediaType(mediaType);
    if (!isSupported) {
      throw new Error(`지원하지 않는 파일 형식이에요: ${mediaType}`);
    }

    if (mediaType === "application/vnd.openxmlformats-officedocument.presentationml.presentation") {
      const extractedText = await extractPptxText(Buffer.from(base64, "base64"));
      contentParts.push({ text: `[강의계획서 PPT 슬라이드 내용]\n${extractedText}` });
    } else if (isAllowedDocumentMediaType(mediaType)) {
      const { value: extractedText } = await mammoth.extractRawText({
        buffer: Buffer.from(base64, "base64"),
      });
      // 텍스트가 거의 없어도(예: 표/그림뿐인 문서) 에러를 던지지 않는다 — 아래에서 평소처럼
      // "확인 필요" 결과로 안전하게 떨어지도록 시스템 프롬프트의 fallback 규칙에 맡긴다.
      contentParts.push({ text: `[강의계획서 워드 문서 내용]\n${extractedText}` });
    } else {
      contentParts.push({ inlineData: { mimeType: mediaType, data: base64 } });
    }
  }

  const instruction =
    files.length > 1
      ? "이 여러 장의 사진/문서는 모두 같은 강의계획서(같은 과목)의 서로 다른 페이지입니다. 전부 종합해서 하나의 과목 정보로 추출해주세요."
      : "이 강의계획서에서 정보를 추출해주세요.";

  const startedAt = Date.now();
  const ask = async (parts: Part[], attemptTimeoutsMs: number[]): Promise<unknown> => {
    const response = await generateContentWithRetry({
      model: AI_MODEL,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA,
      },
    }, attemptTimeoutsMs);
    if (!response.text) throw new Error("강의계획서 정보를 추출하지 못했어요.");
    try {
      return JSON.parse(response.text);
    } catch {
      throw new Error("강의계획서 정보를 추출하지 못했어요.");
    }
  };

  // 1) 한 번에 추출하고, 형식을 코드로 검사·정리한다(review.ts).
  const first = reviewSyllabusCourse(await ask([...contentParts, { text: instruction }], ATTEMPT_TIMEOUTS_MS));
  if (first.issues.length === 0) return SyllabusCourseSchema.parse(first.course);

  // 2) 못 고친 항목이 있으면 그 항목만 한 번 더 묻는다 — 라우트 제한 시간 안에 시간이 남을 때만.
  //    문제없는 강의계획서는 AI를 한 번만 부르므로 무료 한도 사용량은 거의 그대로다.
  const remainingMs = RETRY_BUDGET_MS - (Date.now() - startedAt);
  if (remainingMs < MIN_RETRY_MS) return SyllabusCourseSchema.parse(first.course);
  const retryPrompt = [
    "방금 이 강의계획서에서 추출한 결과에 아래 문제가 있었어요. 문서를 다시 보고 이 항목들만 바로잡아 같은 JSON 형식 전체로 다시 답해주세요.",
    "날짜는 YYYY-MM-DD, 시각은 HH:mm(24시간제), 요일은 0=일 ~ 6=토, 평가 비율은 합이 100 이하인 퍼센트 숫자입니다. 문서에서 확인할 수 없으면 null이나 빈 배열로 두세요.",
    ...first.issues.map((issue) => `- ${issue.detail}`),
  ].join("\n");
  try {
    const retried = reviewSyllabusCourse(
      await ask([...contentParts, { text: instruction }, { text: retryPrompt }], [Math.min(remainingMs, RETRY_ATTEMPT_MAX_MS)])
    );
    return SyllabusCourseSchema.parse(mergeRetriedFields(first.course, first.issues, retried.course, retried.issues));
  } catch {
    // 다시 묻기가 실패해도 처음 결과(문제 항목은 비우고 "확인 필요")는 그대로 쓴다.
    return SyllabusCourseSchema.parse(first.course);
  }
}
