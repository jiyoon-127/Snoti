import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fileExtension, isConvertible } from "@/lib/syllabus/convertible";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILE_BYTES = 20 * 1024 * 1024; // analyze와 같은 한도
const CONVERTER_TIMEOUT_MS = 55_000;

// 강의계획서 변환(작업명세서 #27) — 한글·워드·PPT 파일 하나를 변환 서버(Railway, converter/)로 보내 PDF로 받아온다.
// 분석(/api/syllabus/analyze)과 따로 둔 건, 분석이 이미 60초 제한을 거의 다 쓰기 때문이다.
// CONVERTER_URL·CONVERTER_TOKEN이 없으면 꺼진 상태 — 업로드는 예전과 똑같이 동작한다.
function converterConfig() {
  const url = process.env.CONVERTER_URL;
  const token = process.env.CONVERTER_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

// 업로드 화면이 한글 파일을 받을지 정할 때 묻는다.
export async function GET() {
  return NextResponse.json({ enabled: converterConfig() !== null });
}

export async function POST(request: Request) {
  const config = converterConfig();
  if (!config) return NextResponse.json({ error: "변환 기능이 꺼져 있어요." }, { status: 503 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요." }, { status: 401 });
  }

  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !isConvertible(file.name)) {
    return NextResponse.json({ error: "변환할 수 없는 파일이에요." }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: `${file.name} 파일이 너무 커요. (최대 20MB)` }, { status: 400 });
  }

  try {
    const response = await fetch(`${config.url}/convert`, {
      method: "POST",
      headers: {
        "x-converter-token": config.token,
        "x-file-ext": fileExtension(file.name),
        "Content-Type": "application/octet-stream",
      },
      body: Buffer.from(await file.arrayBuffer()),
      signal: AbortSignal.timeout(CONVERTER_TIMEOUT_MS),
    });
    if (!response.ok) {
      const message = response.status === 503 ? "변환이 밀려 있어요. 잠시 후 다시 시도해주세요." : "파일을 변환하지 못했어요.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
    return new Response(await response.arrayBuffer(), {
      headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "파일을 변환하지 못했어요." }, { status: 502 });
  }
}
