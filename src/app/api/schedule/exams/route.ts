import { refreshBeforePlanning } from "@/lib/google-calendar/sync";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { computeExamPlan, ExamInputSchema, EXAM_PLANNING_SETUP_MESSAGE, loadExamPlanningData, saveExamPlan } from "@/lib/supabase/examPlan";
import { extractStudyFeedback } from "@/lib/quickadd/extract";
import { StudyFeedbackSchema } from "@/lib/quickadd/schema";
import { AI_MOCK_MODE } from "@/lib/gemini";

export const runtime = "nodejs";
const Body = z.object({
  inputs: z.array(ExamInputSchema).max(100), text: z.string().trim().max(1000).optional(),
  feedback: StudyFeedbackSchema.optional(), confirm: z.boolean().default(false),
  version: z.string().optional(), previewTime: z.iso.datetime().optional(),
});

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  try {
    const data = await loadExamPlanningData(supabase, user.id);
    return NextResponse.json({ exams: data.exams, mockMode: AI_MOCK_MODE,
      planningReady: data.planningReady, setupMessage: data.planningReady ? null : EXAM_PLANNING_SETUP_MESSAGE });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "시험을 불러오지 못했어요." }, { status: 400 }); }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "예상 시간·진도·시험 시각을 확인해주세요." }, { status: 400 });
  try {
    await refreshBeforePlanning(user.id);
    const body = parsed.data;
    const data = await loadExamPlanningData(supabase, user.id);
    if (!data.planningReady) return NextResponse.json({ error: EXAM_PLANNING_SETUP_MESSAGE }, { status: 409 });
    if (body.confirm && (!body.version || body.version !== data.version || !body.previewTime)) {
      return NextResponse.json({ error: "일정이나 입력이 변경됐어요. 계획을 다시 계산해주세요." }, { status: 409 });
    }
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    // 과목 이름/ID만 있으면 되는데 data.courses에는 user_id 등 민감한 컬럼까지 다 들어있어서,
    // 외부 AI(Gemini)로 보내기 전에 필요한 필드만 추려낸다.
    const courseNamesOnly = data.courses.map((course) => ({ id: course.id, name: course.name }));
    const feedback = body.text ? await extractStudyFeedback(body.text, courseNamesOnly, today) : body.feedback;
    const previewTime = body.confirm ? body.previewTime! : new Date().toISOString();
    if (Date.parse(previewTime) > Date.now() || Date.now() - Date.parse(previewTime) > 15 * 60000) throw new Error("미리보기가 만료됐어요. 다시 계산해주세요.");
    const plan = computeExamPlan(data, body.inputs, feedback, previewTime);
    if (body.confirm) await saveExamPlan(supabase, data, plan);
    return NextResponse.json({ ...plan.result, version: data.version, previewTime, feedback, saved: body.confirm });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "계획을 계산하지 못했어요." }, { status: 400 }); }
}
