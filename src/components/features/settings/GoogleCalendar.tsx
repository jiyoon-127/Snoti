"use client";
import { useEffect, useState } from "react";
import { googleAction, refreshGoogle } from "@/lib/google-calendar/client";

type Status = {
  configured: boolean;
  connected: boolean;
  account?: string;
  synced?: string;
  selected?: string[];
  problem?: string;
  conflicts?: Record<string, string>;
};
type Cal = { id: string; summary: string };
type Slot = { title: string; start: string; end: string };
type Plan = {
  version: string;
  changes: { id: string; before: Slot | null; after: Slot | null }[];
};
const when = (date: string) =>
  new Date(date).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
const describe = (v: Slot | null) =>
  v ? v.title + " · " + when(v.start) + " ~ " + when(v.end) : "없음";

async function readStatus(): Promise<Status> {
  const res = await fetch("/api/calendar/google", { cache: "no-store" });
  if (!res.ok) throw new Error("연결 상태를 읽지 못했어요.");
  return res.json();
}
export function GoogleStartup() {
  useEffect(() => {
    void refreshGoogle()
      .then((result) => {
        if (result?.connected)
          window.dispatchEvent(new Event("google-calendar-synced"));
      })
      .catch(() => {});
  }, []);
  return null;
}
export function GoogleCalendar({ settings = false }: { settings?: boolean }) {
  const [state, setState] = useState<Status | null>(null),
    [list, setList] = useState<Cal[]>([]),
    [ids, setIds] = useState<string[]>([]);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [plan, setPlan] = useState<Plan | null>(null);
  function applyStatus(s: Status) {
    setState(s);
    setIds(s.selected ?? []);
  }
  useEffect(() => {
    let active = true;
    void readStatus()
      .then((s) => {
        if (!active) return;
        applyStatus(s);
        if (
          settings &&
          new URLSearchParams(location.search).get("google") === "failed"
        )
          setMessage(
            "연결을 완료하지 못했어요. 계정과 동의한 권한을 확인해주세요.",
          );
      })
      .catch(() => {
        if (active) setMessage("Google Calendar 상태를 확인하지 못했어요.");
      });
    return () => {
      active = false;
    };
  }, [settings]);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      applyStatus(await readStatus());
    } catch (e) {
      await readStatus()
        .then(applyStatus)
        .catch(() => {});
      setMessage(e instanceof Error ? e.message : "다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }
  if (!settings && !state?.connected) return null;
  const button = "min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50";
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <h2 className="font-bold">Google Calendar</h2>
      {settings && (
        <>
          <p className="text-sm">
            {state?.connected
              ? state.account
              : state?.configured
                ? "계정을 연결하면 기본 캘린더부터 가져와요."
                : state
                  ? "서버 설정이 필요해요."
                  : "연결 상태 확인 중…"}
          </p>
          <button
            className={button}
            disabled={busy || !state?.configured}
            onClick={() =>
              act(async () => {
                location.assign(
                  (await googleAction<{ url: string }>("connect")).url,
                );
              })
            }
          >
            {state?.connected ? "다시 연결" : "Google 계정 연결"}
          </button>
          {state?.connected && (
            <>
              <p className="text-sm">
                마지막 동기화 {state.synced ? when(state.synced) : "대기 중"}
              </p>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  act(async () =>
                    setList(
                      (await googleAction<{ calendars: Cal[] }>("list"))
                        .calendars,
                    ),
                  )
                }
              >
                가져올 캘린더 선택
              </button>
              {list.length > 0 && (
                <fieldset>
                  {list.map((c) => (
                    <label
                      key={c.id}
                      className="flex min-h-11 items-center gap-2"
                    >
                      <input
                        type="checkbox"
                        checked={ids.includes(c.id)}
                        onChange={(e) =>
                          setIds(
                            e.target.checked
                              ? [...ids, c.id]
                              : ids.filter((x) => x !== c.id),
                          )
                        }
                      />
                      {c.summary}
                    </label>
                  ))}
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        await googleAction("select", { ids });
                        setList([]);
                        setMessage("선택을 저장했어요.");
                      })
                    }
                  >
                    선택 적용
                  </button>
                </fieldset>
              )}
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await googleAction("sync");
                    setMessage("가져오기를 마쳤어요.");
                  })
                }
              >
                지금 동기화하기
              </button>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    if (
                      window.confirm(
                        "Snoti에 저장된 Google 인증 정보와 가져온 일정을 지울까요? Google의 일정은 유지돼요.",
                      )
                    ) {
                      await googleAction("disconnect");
                      setList([]);
                      setPlan(null);
                    }
                  })
                }
              >
                연결 해제
              </button>
            </>
          )}
        </>
      )}
      {state?.connected &&
        Object.entries(state.conflicts ?? {}).map(([id, title]) => (
          <div key={id} className="text-sm">
            <p>Google에서 변경된 일정 · {title}</p>
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await googleAction("keep-google", { id });
                  setPlan(null);
                  setMessage("이 일정은 앞으로 Google에 반영하지 않아요.");
                })
              }
            >
              Google 변경을 유지하고 이 일정 동기화 중단
            </button>
          </div>
        ))}
      {state?.connected && (
        <>
          <button
            className={button}
            disabled={busy}
            onClick={() =>
              act(async () => setPlan(await googleAction<Plan>("preview")))
            }
          >
            확정한 공부 일정의 Google 반영 내역 보기
          </button>
          {plan && (
            <div>
              {plan.changes.length === 0 ? (
                "반영할 변경이 없어요."
              ) : (
                <>
                  <ul className="max-h-64 overflow-auto text-sm">
                    {plan.changes.map((c) => (
                      <li key={c.id} className="border-b py-2">
                        {describe(c.before)} → {describe(c.after)}
                      </li>
                    ))}
                  </ul>
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const result = await googleAction<{ applied: number }>(
                          "export",
                          { version: plan.version },
                        );
                        setPlan(null);
                        setMessage(
                          result.applied + "건을 Google에 반영했어요.",
                        );
                      })
                    }
                  >
                    이 변경을 Snoti 전용 캘린더에 반영
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
      <p role="status" className="text-sm">
        {busy ? "처리 중…" : message || state?.problem}
      </p>
    </section>
  );
}
