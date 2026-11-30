import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { api, GoogleError, hash } from "./google";
import type { Context } from "./sync";

type Slot = { title: string; start: string; end: string };
type Remote = {
  id: string;
  etag: string;
  status?: string;
  summary?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  created?: string;
  updated?: string;
  extendedProperties?: {
    private?: { snotiBlock?: string; snotiOperation?: string };
  };
};
export async function exportPlan(ctx: Context, approved?: string) {
  const access = await ctx.access();
  const path =
    "calendars/" + encodeURIComponent(await ctx.target(access)) + "/events";
  const receipts = ctx.binding.receipts;
  const desired = new Map<string, Slot>();
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await createAdminClient()
      .from("schedule_blocks")
      .select(
        "id,title,starts_at,ends_at,exam_kind,courses(name),status,replaced_by_rebalance,is_ai_placed,originally_ai_placed",
      )
      .eq("user_id", ctx.user)
      .eq("tone", "study")
      .order("id")
      .range(offset, offset + 499);
    if (error) throw new Error("확정한 학습 일정을 읽지 못했어요.");
    for (const b of data) {
      if (ctx.binding.skipped?.includes(b.id)) continue;
      if (
        (!b.is_ai_placed && !b.originally_ai_placed && !receipts[b.id]) ||
        b.replaced_by_rebalance ||
        b.status !== "scheduled" ||
        Date.parse(b.ends_at) < Date.now()
      )
        continue;
      desired.set(b.id, {
        title: [
          b.courses?.name,
          b.exam_kind === "midterm"
            ? "중간고사"
            : b.exam_kind === "final"
              ? "기말고사"
              : "공부",
          b.title,
        ]
          .filter(Boolean)
          .join(" · "),
        start: new Date(b.starts_at).toISOString(),
        end: new Date(b.ends_at).toISOString(),
      });
    }
    if (data.length < 500) break;
  }
  const ids = [
    ...new Set([
      ...desired.keys(),
      ...Object.keys(receipts).filter(
        (id) => Date.parse(receipts[id].end) > Date.now(),
      ),
    ]),
  ].sort();
  const changes = ids.flatMap((id) => {
    const before = receipts[id],
      after = desired.get(id);
    if (before && after && before.fingerprint === hash(JSON.stringify(after)))
      return [];
    return [
      {
        id,
        before: before
          ? { title: before.title, start: before.start, end: before.end }
          : null,
        after: after ?? null,
      },
    ];
  });
  const version = hash(JSON.stringify([ctx.binding.target, changes]));
  if (approved === undefined) return { version, changes };
  if (approved !== version)
    throw new Error("계획이 바뀌었어요. 변경 내용을 다시 확인해주세요.");
  for (const change of changes) {
    const { id, after } = change,
      before = receipts[id];
    const eventId = hash(ctx.user + "/" + id),
      url = path + "/" + eventId;
    const fingerprint = hash(JSON.stringify(after));
    const pending = ctx.binding.pending;
    const retry =
      pending?.blockId === id && pending.fingerprint === fingerprint;
    const operation = retry ? pending.operation : randomUUID();
    // Save intent before sending a mutation. Retry only the exact version the user approved.
    ctx.binding.pending = { blockId: id, fingerprint, operation };
    await ctx.save();
    const body = after && {
      summary: after.title,
      start: { dateTime: after.start },
      end: { dateTime: after.end },
      extendedProperties: {
        private: { snotiBlock: id, snotiOperation: operation },
      },
    };
    try {
      let existing: Remote | undefined;
      if (before || retry) {
        try {
          existing = await api<Remote>(access, url);
        } catch (err) {
          if (!(err instanceof GoogleError && [404, 410].includes(err.status)))
            throw err;
          if (before && (after || !retry)) throw err; // Externally deleted. Never recreate.
        }
      }
      if (
        retry &&
        after &&
        !before &&
        existing?.created &&
        existing.created === existing.updated &&
        existing.extendedProperties?.private?.snotiOperation === operation &&
        existing.summary === after.title &&
        Date.parse(existing.start?.dateTime ?? "") ===
          Date.parse(after.start) &&
        Date.parse(existing.end?.dateTime ?? "") === Date.parse(after.end)
      ) {
        receipts[id] = { ...after, etag: existing.etag, fingerprint };
        delete ctx.binding.pending;
        await ctx.save();
        continue;
      }
      if (before && existing) {
        if (
          existing.etag !== before.etag ||
          existing.status === "cancelled" ||
          existing.extendedProperties?.private?.snotiBlock !== id
        )
          throw new GoogleError(412);
      }
      if (after && body) {
        const saved = before
          ? await api<Remote>(access, url, "PATCH", body, before.etag)
          : await api<Remote>(access, path, "POST", { ...body, id: eventId });
        receipts[id] = {
          ...after,
          etag: saved.etag,
          fingerprint: hash(JSON.stringify(after)),
        };
      } else {
        if (existing) await api(access, url, "DELETE", undefined, before.etag);
        delete receipts[id];
      }
      delete ctx.binding.pending;
      await ctx.save();
    } catch (err) {
      if (
        err instanceof GoogleError &&
        [404, 409, 410, 412].includes(err.status)
      ) {
        (ctx.binding.conflicts ??= {})[id] = after?.title ?? before.title;
        await ctx.save();
        throw new Error(
          "Google에서 일정이 바뀌었거나 이전 요청 결과가 불확실해요. 충돌한 일정: " +
            (after?.title ?? before.title),
        );
      }
      throw err;
    }
  }
  delete ctx.state.problem;
  await ctx.save();
  return { version, changes: [], applied: changes.length };
}
