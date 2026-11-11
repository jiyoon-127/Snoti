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

// 파일럿 지표에서 빼는 팀원·테스트 계정(auth 사용자 ID). since를 줄 때만 쓴다.
const EXCLUDED_USER_IDS = new Set([
  "482ada33-d387-4a9a-b1d0-80a31bfe06e6", // 지윤
  "88b2be3e-d33f-4bfb-bdc9-87bebbd5b9b0",
  "77e494a1-71fb-4c6c-8f31-f2bb3ed79990", // 민기
  "006940c5-57d9-43b8-99ed-076f4b6e25b2", // 자동 테스트
  "b8513d41-5b78-4f7e-b8e4-9e020cc8a191", // 자동 테스트
  "c01212bc-17bb-45c8-8376-623e772a2a80", // 준원
  "4f3ae87f-4f51-4b35-9d4c-c6bf10221227", // 따뜻한감자빵
  "1ff52940-a8c2-4061-8351-556205180e52", // 이건희 — 안 쓰는 중복 계정(KunHee Lee 계정을 씀)
]);

// 파일럿 지표 백오피스(작업 명세서 #25) — 피드백 백오피스(/api/admin/feedback)와 같은 비밀번호로
// 막고, 서비스 롤 키로 모든 사용자의 행을 읽어 README의 4개 지표를 계산한다. since(파일럿 시작일,
// YYYY-MM-DD)를 주면 가입일과 상관없이 그날 이후에 생긴 데이터만 센다. 이때 사용자는 익명 계정과
// EXCLUDED_USER_IDS를 뺀 전원이고, 2주차 재방문율도 모두 since부터 센다.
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
    // 한국 시간 자정 기준으로 자른다
    const sinceAt = since ? `${since}T00:00:00+09:00` : null;

    // 개발 중에 생긴 익명 계정은 since를 줄 때 빼야 해서, auth 사용자 목록에서 골라 둔다.
    const anonymousIds = new Set<string>();
    if (since) {
      for (let page = 1; ; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
        if (error) throw new Error(error.message);
        for (const user of data.users) if (user.is_anonymous) anonymousIds.add(user.id);
        if (data.users.length < PAGE_SIZE) break;
      }
    }

    const profiles = await fetchAll((from, to) =>
      admin.from("profiles").select("id, created_at, experiment_group").order("id").range(from, to)
    );
    const users: MetricsUser[] = profiles
      .filter((row) => !since || (!anonymousIds.has(row.id) && !EXCLUDED_USER_IDS.has(row.id)))
      .map((row) => ({
        id: row.id,
        createdAt: row.created_at,
        experimentGroup: row.experiment_group,
      }));
    const userIds = new Set(users.map((user) => user.id));

    const [blocks, visits, quickTasks] = await Promise.all([
      fetchAll((from, to) => {
        let query = admin
          .from("schedule_blocks")
          .select("user_id, ends_at, status")
          .eq("is_ai_placed", true)
          .eq("tone", "study");
        if (sinceAt) query = query.gte("starts_at", sinceAt);
        return query.order("id").range(from, to);
      }),
      fetchAll((from, to) => {
        let query = admin.from("app_visits").select("user_id, visit_date");
        if (since) query = query.gte("visit_date", since);
        return query.order("id").range(from, to);
      }),
      fetchAll((from, to) => {
        let query = admin.from("quick_tasks").select("user_id, category");
        if (sinceAt) query = query.gte("created_at", sinceAt);
        return query.order("id").range(from, to);
      }),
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
      cohortStart: since,
    });

    // 측정 보완 지표(0043) — 마이그레이션 전이면 칸이 없어 실패하므로, 기존 지표는 그대로 보여주고 이것만 비운다.
    let measurement = null;
    let measurementError: string | null = null;
    try {
      const [studyBlocks, events, alerts] = await Promise.all([
        fetchAll((from, to) => {
          let query = admin
            .from("schedule_blocks")
            .select("id, user_id, starts_at, ends_at, status, actual_minutes, completion_method, originally_ai_placed, replaced_by_rebalance")
            .eq("tone", "study");
          if (sinceAt) query = query.gte("starts_at", sinceAt);
          return query.order("id").range(from, to);
        }),
        fetchAll((from, to) => {
          let query = admin.from("pilot_events").select("user_id, kind, block_id, detail");
          if (sinceAt) query = query.gte("created_at", sinceAt);
          return query.order("id").range(from, to);
        }),
        fetchAll((from, to) => {
          let query = admin.from("focus_start_alerts").select("user_id, block_id, outcome");
          if (sinceAt) query = query.gte("block_starts_at", sinceAt);
          return query.order("id").range(from, to);
        }),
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
