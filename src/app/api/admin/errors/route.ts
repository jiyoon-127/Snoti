import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// 참가자 오류 백오피스(/admin/errors) — 피드백·지표 백오피스와 같은 팀 비밀번호로 막고, 서비스 롤
// 키로 client_errors(0040)를 읽는다. 같은 오류(어디서 + 무슨 문장)끼리 묶어서 몇 번·몇 명에게
// 났는지 보여주고, 최근 오류도 따로 보여준다.
// action: "clear"는 파일럿이 끝났을 때 동의서에 안내한 대로 기록을 전부 지우는 용도.
const MAX_ROWS = 1000;
const RECENT_COUNT = 50;
const DEFAULT_DAYS = 7;

export type ErrorGroup = {
  source: string;
  message: string;
  count: number;
  userCount: number;
  pages: string[];
  devices: string[];
  lastSeenAt: string;
};

export type RecentError = {
  id: string;
  source: string;
  message: string;
  page: string;
  device: string;
  createdAt: string;
};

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

  const admin = createAdminClient();

  if (body?.action === "clear") {
    // 조건 없는 delete는 PostgREST가 막아서, "모든 행에 해당하는" 조건을 붙인다.
    const { error } = await admin.from("client_errors").delete().not("id", "is", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ cleared: true });
  }

  const days = Number.isInteger(body?.days) && body.days > 0 && body.days <= 90 ? body.days : DEFAULT_DAYS;
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("client_errors")
    .select("id, user_id, source, message, page, device, created_at")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = data ?? [];
  const groups = new Map<string, ErrorGroup & { userIds: Set<string> }>();
  for (const row of rows) {
    const key = `${row.source}\u0000${row.message}`;
    const group = groups.get(key) ?? {
      source: row.source,
      message: row.message,
      count: 0,
      userCount: 0,
      pages: [],
      devices: [],
      lastSeenAt: row.created_at, // 최신순으로 읽어서 처음 본 게 가장 최근
      userIds: new Set<string>(),
    };
    group.count += 1;
    group.userIds.add(row.user_id);
    if (!group.pages.includes(row.page)) group.pages.push(row.page);
    if (!group.devices.includes(row.device)) group.devices.push(row.device);
    groups.set(key, group);
  }

  const groupList: ErrorGroup[] = [...groups.values()]
    .map(({ userIds, ...group }) => ({ ...group, userCount: userIds.size }))
    .sort((a, b) => b.userCount - a.userCount || b.count - a.count);

  const recent: RecentError[] = rows.slice(0, RECENT_COUNT).map((row) => ({
    id: row.id,
    source: row.source,
    message: row.message,
    page: row.page,
    device: row.device,
    createdAt: row.created_at,
  }));

  return NextResponse.json({ days, total: rows.length, isTruncated: rows.length === MAX_ROWS, groups: groupList, recent });
}
