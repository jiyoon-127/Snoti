import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeMeasurementMetrics, computePilotMetrics, type MetricsUser } from "@/lib/pilot/metrics";

export const runtime = "nodejs";

// Supabase(PostgREST)는 한 번에 최대 1000행만 돌려줘서, 그보다 많을 수 있는 표는 나눠서 끝까지 읽는다.
const PAGE_SIZE = 1000;

async function fetchAll<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

// 파일럿 지표 백오피스(작업 명세서 #25) — 피드백 백오피스(/api/admin/feedback)와 같은 비밀번호로
// 막고, 서비스 롤 키로 모든 사용자의 행을 읽어 README의 4개 지표를 계산한다. since(파일럿 시작일,
// YYYY-MM-DD)를 주면 그날 이후 가입한 사용자만 센다 — 그 전에 가입한 팀원·지인 테스터를 빼기 위함.
export async function POST(request: Request) {
  const adminPassword = process.env.ADMIN_FEEDBACK_PASSWORD;
  if (!adminPassword) {
    return NextResponse.json(
      { error: "ADMIN_FEEDBACK_PASSWORD가 설정되지 않았어요. 환경변수를 추가해주세요." },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => null);
  if (body?.password !== adminPassword) {
    return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  }
  const since = typeof body?.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.since) ? body.since : null;

  const admin = createAdminClient();
  try {
    const profiles = await fetchAll((from, to) => {
      let query = admin.from("profiles").select("id, created_at, experiment_group").order("id").range(from, to);
      // 한국 시간 자정 기준으로 자른다
      if (since) query = query.gte("created_at", `${since}T00:00:00+09:00`);
      return query;
    });
    const users: MetricsUser[] = profiles.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      experimentGroup: row.experiment_group,
    }));
    const userIds = new Set(users.map((user) => user.id));

    const [blocks, visits, quickTasks] = await Promise.all([
      fetchAll((from, to) =>
        admin
          .from("schedule_blocks")
          .select("user_id, ends_at, status")
          .eq("is_ai_placed", true)
          .eq("tone", "study")
          .order("id")
          .range(from, to)
      ),
      fetchAll((from, to) => admin.from("app_visits").select("user_id, visit_date").order("id").range(from, to)),
      fetchAll((from, to) => admin.from("quick_tasks").select("user_id, category").order("id").range(from, to)),
    ]);

    const metrics = computePilotMetrics({
      users,
      blocks: blocks
        .filter((row) => userIds.has(row.user_id))
        .map((row) => ({ userId: row.user_id, endsAt: row.ends_at, status: row.status })),
      visits: visits
        .filter((row) => userIds.has(row.user_id))
        .map((row) => ({ userId: row.user_id, visitDate: row.visit_date })),
      quickTasks: quickTasks.map((row) => ({ userId: row.user_id, category: row.category })),
      now: new Date(),
    });

    // 측정 보완 지표(0043) — 마이그레이션 전이면 칸이 없어 실패하므로, 기존 지표는 그대로 보여주고 이것만 비운다.
    let measurement = null;
    let measurementError: string | null = null;
    try {
      const [studyBlocks, events, alerts] = await Promise.all([
        fetchAll((from, to) =>
          admin
            .from("schedule_blocks")
            .select("id, user_id, starts_at, ends_at, status, actual_minutes, completion_method, originally_ai_placed, replaced_by_rebalance")
            .eq("tone", "study")
            .order("id")
            .range(from, to)
        ),
        fetchAll((from, to) =>
          admin.from("pilot_events").select("user_id, kind, block_id, detail").order("id").range(from, to)
        ),
        fetchAll((from, to) =>
          admin.from("focus_start_alerts").select("user_id, block_id, outcome").order("id").range(from, to)
        ),
      ]);
      measurement = computeMeasurementMetrics({
        blocks: studyBlocks
          .filter((row) => userIds.has(row.user_id))
          .map((row) => ({
            id: row.id,
            userId: row.user_id,
            startsAt: row.starts_at,
            endsAt: row.ends_at,
            status: row.status,
            actualMinutes: row.actual_minutes,
            completionMethod: row.completion_method,
            originallyAiPlaced: row.originally_ai_placed,
            replacedByRebalance: row.replaced_by_rebalance,
          })),
        events: events
          .filter((row) => userIds.has(row.user_id))
          .map((row) => ({
            userId: row.user_id,
            kind: row.kind,
            blockId: row.block_id,
            detail: (row.detail ?? {}) as { trigger?: string; choice?: string; count?: number },
          })),
        alerts: alerts
          .filter((row) => userIds.has(row.user_id))
          .map((row) => ({ blockId: row.block_id, outcome: row.outcome as "pending" | "acted" | "ignored" | "void" })),
        now: new Date(),
      });
    } catch (error) {
      measurementError =
        error instanceof Error ? `측정 보완 지표를 계산하지 못했어요 (0043·0044 마이그레이션 확인): ${error.message}` : null;
    }

    return NextResponse.json({ metrics, measurement, measurementError, since });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "지표를 계산하지 못했어요." },
      { status: 500 }
    );
  }
}
