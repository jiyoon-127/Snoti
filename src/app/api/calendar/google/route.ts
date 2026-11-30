import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  calendars,
  configured,
  GoogleError,
  hash,
  nonce,
  scopes,
  seal,
  token,
  unseal,
} from "@/lib/google-calendar/google";
import { locked, status } from "@/lib/google-calendar/sync";
import { exportPlan } from "@/lib/google-calendar/export";

const cookieName = "snoti_calendar_oauth";
const redirectUri = () => process.env.GOOGLE_CALENDAR_REDIRECT_URI!;
const cookieOptions = () => ({
  httpOnly: true,
  secure: new URL(redirectUri()).protocol === "https:",
  sameSite: "lax" as const,
  path: "/api/calendar/google",
  maxAge: 600,
});
const identity = async () =>
  (await (await createClient()).auth.getUser()).data.user?.id;
const reply = (data: unknown, code = 200) =>
  NextResponse.json(data, {
    status: code,
    headers: { "Cache-Control": "private, no-store" },
  });
const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["connect", "sync", "list", "disconnect", "preview"]),
  }),
  z.object({
    action: z.literal("select"),
    ids: z.array(z.string().min(1).max(1024)).max(30),
  }),
  z.object({ action: z.literal("keep-google"), id: z.string().uuid() }),
  z.object({ action: z.literal("export"), version: z.string().length(64) }),
]);
export async function POST(request: Request) {
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "요청 출처를 확인해주세요." }, 403);
  const user = await identity();
  if (!user) return reply({ error: "다시 로그인해주세요." }, 401);
  try {
    const body = Body.parse(await request.json());
    if (!configured())
      return body.action === "sync"
        ? reply({ connected: false })
        : reply({ error: "Google Calendar 서버 설정이 필요해요." }, 503);
    if (body.action === "connect") {
      const verifier = nonce(),
        state = nonce();
      (await cookies()).set(
        cookieName,
        seal(
          JSON.stringify({ state, verifier, expires: Date.now() + 600000 }),
          user + "/oauth",
        ),
        cookieOptions(),
      );
      const params = new URLSearchParams({
        client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: scopes.join(" "),
        access_type: "offline",
        prompt: "consent select_account",
        state,
        code_challenge: Buffer.from(hash(verifier), "hex").toString(
          "base64url",
        ),
        code_challenge_method: "S256",
      });
      return reply({
        url: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
      });
    }
    if (body.action === "sync" && !(await status(user)).connected)
      return reply({ connected: false });
    const result = await locked(user, false, async (ctx) => {
      if (body.action === "disconnect") {
        const bindings = ctx.state.bindings;
        for (const key of Object.keys(ctx.state))
          delete ctx.state[key as keyof typeof ctx.state];
        ctx.state.bindings = bindings;
        await ctx.save([]);
        return { connected: false };
      }
      if (!ctx.state.credentials) throw new GoogleError(401);
      if (body.action === "keep-google") {
        if (!ctx.binding.conflicts?.[body.id])
          throw new Error("충돌 상태를 다시 확인해주세요.");
        (ctx.binding.skipped ??= []).push(body.id);
        delete ctx.binding.conflicts[body.id];
        delete ctx.binding.receipts[body.id];
        if (ctx.binding.pending?.blockId === body.id)
          delete ctx.binding.pending;
        delete ctx.state.problem;
        await ctx.save();
        return { ok: true };
      }
      if (body.action === "list")
        return {
          calendars: (await calendars(await ctx.access()))
            .filter((c) => c.id !== ctx.binding.target)
            .map(({ id, summary }) => ({ id, summary })),
        };
      if (body.action === "preview" || body.action === "export")
        return exportPlan(ctx, "version" in body ? body.version : undefined);
      await ctx.sync("ids" in body ? body.ids : undefined);
      return { connected: true, synced: ctx.state.synced };
    });
    return reply(result);
  } catch (err) {
    return reply(
      {
        error:
          err instanceof z.ZodError
            ? "요청 형식을 확인해주세요."
            : err instanceof Error
              ? err.message
              : "동기화 실패",
      },
      err instanceof GoogleError ? err.status : 400,
    );
  }
}
export async function GET(request: Request) {
  const user = await identity();
  if (!user) return reply({ error: "다시 로그인해주세요." }, 401);
  const params = new URL(request.url).searchParams;
  if (!params.has("code") && !params.has("error") && !params.has("state")) {
    try {
      return reply(await status(user));
    } catch {
      return reply({ error: "Google Calendar DB 설정을 확인해주세요." }, 503);
    }
  }
  if (!configured())
    return reply({ error: "Google Calendar 서버 설정이 필요해요." }, 503);
  const dest = new URL("/settings", redirectUri());
  const jar = await cookies(),
    value = jar.get(cookieName)?.value;
  jar.set(cookieName, "", { ...cookieOptions(), maxAge: 0 });
  try {
    if (!value) throw new Error();
    const proof = JSON.parse(unseal(value, user + "/oauth"));
    if (
      proof.expires < Date.now() ||
      !params.get("state") ||
      params.get("state") !== proof.state ||
      !params.get("code")
    )
      throw new Error();
    const fresh = await token({
      grant_type: "authorization_code",
      code: params.get("code")!,
      redirect_uri: redirectUri(),
      code_verifier: proof.verifier,
    });
    if (
      !fresh.refresh_token ||
      !scopes.every((s) => fresh.scope.split(" ").includes(s))
    )
      throw new Error();
    const list = await calendars(fresh.access_token),
      primary = list.find((c) => c.primary);
    if (!primary) throw new Error();
    await locked(user, true, async (ctx) => {
      if (ctx.state.credentials && primary.id !== ctx.state.account)
        throw new Error("먼저 기존 연결을 해제해주세요.");
      const first = !ctx.state.credentials;
      ctx.state.account = primary.id;
      ctx.setCredentials({
        access: fresh.access_token,
        refresh: fresh.refresh_token!,
        until: Date.now() + fresh.expires_in * 1000,
      });
      if (first)
        ctx.state.sources = [{ id: primary.id, window: "", events: {} }];
      await ctx.save();
      await ctx.sync();
    });
    dest.searchParams.set("google", "connected");
  } catch {
    dest.searchParams.set("google", "failed");
  }
  return NextResponse.redirect(dest, {
    headers: { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" },
  });
}
