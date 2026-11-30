"use client";

import { GoogleCalendar } from "@/components/features/settings/GoogleCalendar";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { formatMinutesKorean } from "@/lib/duration";
import { toTimeRangeLabel, weekdayLabel, toMonthDay, todayDateOnly } from "@/lib/scheduling/format";
import type { ExamSettings, StudyFeedback } from "@/lib/scheduling/examConfig";
import type { planExamStudyBlocks } from "@/lib/scheduling/placeStudyBlocks";

type Exam = ExamSettings & { courseId: string; courseName: string; kind: "midterm" | "final";
  examDate: string; gradeWeightPercent: number; estimatedHours: number | null; scope: string | null };
type Preview = ReturnType<typeof planExamStudyBlocks> & { version: string; previewTime: string; feedback?: StudyFeedback };
const field = "mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-2 text-sm dark:border-slate-700";

async function requestPlan(body: object, signal?: AbortSignal): Promise<Preview> {
  const response = await fetch("/api/schedule/exams", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function ExamStudyPlanner({ focusCourseId, focusKind }: { focusCourseId?: string; focusKind?: "midterm" | "final" }) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [mockMode, setMockMode] = useState(false);
  const [planningReady, setPlanningReady] = useState(false);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/schedule/exams").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!cancelled) {
        setExams(data.exams); setMockMode(data.mockMode);
        setPlanningReady(data.planningReady); setSetupMessage(data.setupMessage);
      }
    }).catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  function edit(index: number, patch: Partial<Exam>) {
    if (Object.entries(patch).every(([key, value]) => Object.is(exams[index]?.[key as keyof Exam], value))) return;
    setExams((current) => current.map((exam, i) => i === index ? { ...exam, ...patch } : exam));
    setPreview(null); setSaved(false);
  }

  const inputs = exams.filter((e) => e.estimatedHours !== null).map((e) => ({
    courseId: e.courseId, kind: e.kind, estimatedHours: e.estimatedHours, scope: e.scope,
    importance: e.importance, difficulty: e.difficulty, progress: e.progress, examTime: e.examTime, sessionMinutes: e.sessionMinutes,
  }));
  const serializedInputs = JSON.stringify(inputs);
  const selectedIndex = exams.findIndex((e) => e.courseId === focusCourseId && e.kind === focusKind);
  const selected = exams[selectedIndex];
  const autoPreview = Boolean(focusCourseId && selected && selected.estimatedHours !== null &&
    Number.isFinite(selected.estimatedHours) && selected.estimatedHours > 0 && planningReady);

  // 시험 상세는 기존처럼 예상 시간을 입력하면 미리보기를 자동으로 계산한다.
  useEffect(() => {
    if (!autoPreview) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true); setError(null);
      try {
        const result = await requestPlan({ inputs: JSON.parse(serializedInputs) }, controller.signal);
        if (!controller.signal.aborted) { setPreview(result); setSaved(false); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "계산하지 못했어요.");
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [autoPreview, serializedInputs]);

  async function calculate(confirm = false, useFeedback = false) {
    if (busy || !planningReady) return;
    setBusy(true); setError(null);
    try {
      const result = await requestPlan({ inputs, confirm, ...(confirm
        ? { version: preview?.version, previewTime: preview?.previewTime, feedback: preview?.feedback }
        : useFeedback ? { text } : {}) });
      setPreview(result); setSaved(confirm);
      if (confirm) {
        setText("");
        const refresh = await fetch("/api/schedule/exams");
        const data = await refresh.json();
        if (!refresh.ok) throw new Error(data.error);
        setExams(data.exams);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "계획을 계산하지 못했어요."); }
    finally { setBusy(false); }
  }

  const feedback = <>{saved && <GoogleCalendar />}<ExamStudyFeedback text={text} setText={setText} busy={busy} preview={preview} saved={saved}
    mockMode={mockMode} disabled={!planningReady} onCalculate={() => calculate(false, true)} /></>;

  if (focusCourseId) return <ExamPlanDetail exam={selected} index={selectedIndex} exams={exams} preview={preview}
    loaded={loaded} busy={busy} error={error} saved={saved} setupMessage={setupMessage} feedback={feedback}
    edit={edit} onConfirm={() => calculate(true)} onCalculate={() => calculate()} />;

  return <section className="mb-5 rounded-xl border border-sky-100 bg-sky-50 p-4 text-slate-900 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-slate-50">
    <h2 className="flex items-center gap-2 font-bold text-sky-600 dark:text-sky-400"><SparkleIcon className="h-4 w-4" />AI 시험 학습 계획</h2>
    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">여러 시험의 중요도와 실제 빈 시간을 함께 계산해요. 입력한 시험만 포함하며, 시험 시각을 모르면 전날까지만 배치해요.</p>
    {!loaded && <p className="mt-3 text-sm">시험을 불러오는 중...</p>}
    {loaded && !exams.length && !error && <p className="mt-3 text-sm">다가오는 시험을 과목 정보에서 등록해주세요.</p>}
    {setupMessage && <p role="status" className="mt-3 text-sm text-amber-700 dark:text-amber-400">{setupMessage}</p>}
    <fieldset disabled={busy || !planningReady} className="mt-3 space-y-3 disabled:opacity-60">
      {exams.map((exam, index) => <details key={`${exam.courseId}:${exam.kind}`}
        className="rounded-lg bg-white p-3 dark:bg-slate-900">
        <summary className="cursor-pointer text-sm font-semibold">{exam.courseName} · {exam.kind === "midterm" ? "중간고사" : "기말고사"} · {exam.examDate}</summary>
        <p className="mt-2 text-xs text-slate-500">평가 비중 {exam.gradeWeightPercent}% · 예상 시간 미입력 시 제외</p>
        <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
          <label>예상 전체 학습 시간<input aria-label={`${exam.courseName} 예상 학습 시간`} className={field} type="number" min="0.5" max="1000" step="0.5" value={exam.estimatedHours ?? ""}
            onChange={(e) => edit(index, { estimatedHours: e.target.value === "" ? null : Number(e.target.value) })} placeholder="시간" /></label>
          <ExamStudyPreferences exam={exam} index={index} edit={edit} />
          <label>시험 범위<input className={field} value={exam.scope ?? ""} onChange={(e) => edit(index, { scope: e.target.value || null })} placeholder="예: 1~12장" /></label>
        </div>
      </details>)}
      {exams.length > 0 && <button type="button" onClick={() => calculate()} className="w-full rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold text-white">{busy ? "처리 중..." : "AI 계획 생성 / 다시 계산"}</button>}
    </fieldset>
    {error && <p role="alert" className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
    {preview && <div className="mt-4 space-y-3" aria-live="polite">
      <p className="text-sm font-semibold">{saved ? "캘린더에 반영했어요" : "계획 미리보기 · 아직 저장되지 않았어요"}</p>
      {preview.feedback && <p className="text-xs text-sky-700 dark:text-sky-300">요청 해석: {preview.feedback.courseId ? exams.find((e) => e.courseId === preview.feedback?.courseId)?.courseName : "전체 과목"} · {preview.feedback.date ?? "전체 기간"} · {preview.feedback.action === "increase" ? "늘리기" : preview.feedback.action === "decrease" ? "줄이기" : "기본 비율로 유지"} (강도 {preview.feedback.intensity})</p>}
      <p className="text-xs text-slate-500">배치 가능 상한 {formatMinutesKorean(preview.availableMinutes)} · {preview.placed.length}개 학습 블록</p>
      {preview.allocations.map((a) => <p key={a.taskId} className="text-sm">{a.title}: {formatMinutesKorean(a.plannedMinutes)}
        <span className="ml-2 text-xs text-sky-600 dark:text-sky-400">({a.plannedMinutes - a.beforeMinutes >= 0 ? "+" : "−"}{formatMinutesKorean(Math.abs(a.plannedMinutes - a.beforeMinutes))})</span></p>)}
      {preview.unplaced.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">빈 시간이나 시험 전 시간이 부족해 목표 시간을 모두 배치하지 못했어요.</p>}
      {preview.allocations.some((a) => a.remainingStudyMinutes > 0) && <p className="text-xs text-amber-700 dark:text-amber-400">예상 학습량 중 {formatMinutesKorean(preview.allocations.reduce((sum, a) => sum + a.remainingStudyMinutes, 0))}은 이번 계획에 포함되지 않았어요. 가용 시간과 피드백을 반영한 결과예요.</p>}
      <details><summary className="cursor-pointer text-sm">학습 일정 확인</summary>
        <ul className="mt-2 space-y-2 text-xs">{[...preview.placed].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((b) => <li key={`${b.taskId}:${b.startsAt}`}>
          {b.startsAt.slice(0, 10)} · {toTimeRangeLabel(b.startsAt, b.endsAt)} · {b.title}
        </li>)}</ul>
      </details>
      {!saved && <button type="button" disabled={busy} onClick={() => calculate(true)} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-bold text-white disabled:opacity-60">확인하고 시간표에 반영</button>}
      {saved && <Link href="/home/calendar" className="block text-sm text-sky-600 underline dark:text-sky-400">캘린더에서 보기</Link>}
    </div>}
    {loaded && exams.length > 0 && feedback}
  </section>;
}

function ExamStudyFeedback({ text, setText, busy, preview, saved, mockMode, disabled, onCalculate }: {
  text: string; setText: (text: string) => void; busy: boolean; preview: Preview | null;
  saved: boolean; mockMode: boolean; disabled: boolean; onCalculate: () => void;
}) {
  return <div className="mt-4 border-t border-sky-100 pt-3 dark:border-sky-900">
      <label className="text-sm font-semibold" htmlFor="exam-study-feedback">계획에 피드백 남기기</label>
      <textarea id="exam-study-feedback" className={field} disabled={busy || disabled} value={text} onChange={(e) => { setText(e.target.value); }} maxLength={1000} placeholder="예: 물리 공부 시간을 늘려줘 / 오늘은 조금 덜 공부하고 싶어" />
      <p className="mt-1 text-xs text-slate-500">저장한 계획을 기준으로 미래 일정만 조정해요.{mockMode ? " 현재 간단한 문장 분석 모드예요." : ""}</p>
      <button type="button" disabled={busy || disabled || !text.trim() || (!!preview && !saved)} onClick={onCalculate} className="mt-2 w-full rounded-xl border border-sky-300 py-3 text-sm font-semibold text-sky-600 disabled:opacity-50 dark:text-sky-400">피드백 반영 결과 보기</button>
      {!!preview && !saved && <p className="mt-1 text-xs text-slate-500">현재 미리보기를 시간표에 반영한 다음 피드백을 입력해주세요.</p>}
    </div>;
}

function ExamStudyPreferences({ exam, index, edit }: { exam: Exam; index: number; edit: (index: number, patch: Partial<Exam>) => void }) {
  return <>
    <label>현재 진도 (%)<input className={field} type="number" min="0" max="100" value={exam.progress} onChange={(e) => edit(index, { progress: Number(e.target.value) })} /></label>
    <label>과목 중요도<select className={field} value={exam.importance} onChange={(e) => edit(index, { importance: Number(e.target.value) })}>
      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}{n === 3 ? " (보통)" : ""}</option>)}
    </select></label>
    <label>체감 난이도<select className={field} value={exam.difficulty} onChange={(e) => edit(index, { difficulty: Number(e.target.value) })}>
      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}{n === 1 ? " (쉬움)" : n === 3 ? " (보통)" : n === 5 ? " (어려움)" : ""}</option>)}
    </select></label>
    <label>시험 시각 (선택)<input className={field} type="time" value={exam.examTime ?? ""} onChange={(e) => edit(index, { examTime: e.target.value || null })} /></label>
    <label>학습 블록 길이<select className={field} value={exam.sessionMinutes} onChange={(e) => edit(index, { sessionMinutes: Number(e.target.value) })}>
      <option value={40}>짧게 40분</option><option value={50}>기본 50분</option><option value={90}>길게 90분</option>
    </select></label>
  </>;
}

function ExamPlanDetail({ exam, index, exams, preview, loaded, busy, error, saved, setupMessage, feedback, edit, onConfirm, onCalculate }: {
  exam?: Exam; index: number; exams: Exam[]; preview: Preview | null; loaded: boolean; busy: boolean;
  error: string | null; saved: boolean; setupMessage: string | null; feedback: React.ReactNode;
  edit: (index: number, patch: Partial<Exam>) => void; onConfirm: () => void; onCalculate: () => void;
}) {
  const router = useRouter();
  if (!loaded) return <div className="flex h-full items-center justify-center"><Spinner /></div>;
  const allocation = preview?.allocations.find((a) => a.taskId === `${exam?.courseId}:${exam?.kind}`);
  const sessions = preview?.placed.filter((b) => b.taskId === allocation?.taskId) ?? [];
  const validHours = exam?.estimatedHours !== null && Number.isFinite(exam?.estimatedHours) && (exam?.estimatedHours ?? 0) > 0;
  const daysUntilExam = exam ? Math.max(1, Math.round((Date.parse(`${exam.examDate}T00:00:00Z`) - Date.parse(`${todayDateOnly()}T00:00:00Z`)) / 86400000)) : 1;
  const date = exam ? toMonthDay(`${exam.examDate}T00:00:00+09:00`) : null;
  return <div className="flex flex-1 flex-col">
    <div className="flex items-center gap-3 px-4 pt-6">
      <button type="button" onClick={() => router.push("/exams")} aria-label="뒤로" className="text-slate-400 dark:text-slate-500"><ChevronLeftIcon className="h-5 w-5" /></button>
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">시험 대비 플랜</h1>
        {exam && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{exam.courseName} · {exam.kind === "midterm" ? "중간고사" : "기말고사"}</p>}
      </div>
    </div>
    <div className="flex-1 overflow-y-auto px-4 py-6">
      {error && <div role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">{error}</div>}
      {!exam && !error && <p className="text-sm text-slate-500">시험 날짜를 찾을 수 없어요.</p>}
      {exam && <div className="flex flex-col gap-3">
        <fieldset disabled={busy || !!setupMessage} className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><p className="text-sm text-slate-400 dark:text-slate-500">시험일까지</p><p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">{date?.month}월 {date?.day}일</p></div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><p className="text-sm text-slate-400 dark:text-slate-500">평가 비중</p><p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">{exam.gradeWeightPercent}%</p></div>
          <label className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><span className="text-sm text-slate-400 dark:text-slate-500">시험 범위</span>
            <input value={exam.scope ?? ""} onChange={(e) => edit(index, { scope: e.target.value || null })} placeholder="예: 1~12장" className="mt-1 w-full border-b border-slate-200 bg-transparent text-base font-bold text-slate-900 outline-none focus:border-sky-400 dark:border-slate-700 dark:text-slate-50" />
          </label>
          <label className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><span className="text-sm text-slate-400 dark:text-slate-500">예상 학습 시간</span>
            <div className="mt-1 flex items-baseline gap-1"><input type="number" min="0.5" max="1000" step="0.5" value={exam.estimatedHours ?? ""} onChange={(e) => edit(index, { estimatedHours: e.target.value === "" ? null : Number(e.target.value) })} placeholder="예: 18" className="w-full min-w-0 border-b border-slate-200 bg-transparent text-base font-bold text-slate-900 outline-none focus:border-sky-400 dark:border-slate-700 dark:text-slate-50" /><span className="shrink-0 text-sm text-slate-400 dark:text-slate-500">시간</span></div>
          </label>
        </fieldset>
        {setupMessage && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">{setupMessage}</p>}
        <details className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
          <summary className="cursor-pointer text-sm font-semibold text-slate-600 dark:text-slate-300">학습 계획 설정</summary>
          <fieldset disabled={busy || !!setupMessage} className="mt-3 grid grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300"><ExamStudyPreferences exam={exam} index={index} edit={edit} /></fieldset>
          <p className="mt-3 text-xs text-slate-500">예상 시간이 입력된 다른 시험도 함께 배분해요. <Link href="/exams" className="text-sky-500 underline">시험 목록에서 전체 계획 설정</Link></p>
        </details>
        {!validHours && <p className="px-1 text-sm text-slate-400 dark:text-slate-500">예상 학습 시간을 입력하면, 시험일까지 하루에 얼마씩 공부하면 좋을지 계산해드려요.</p>}
        {validHours && !setupMessage && <div className="rounded-xl bg-sky-50 p-4 dark:bg-sky-500/10">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400"><SparkleIcon className="h-4 w-4" />AI 계산 결과</p>
          {busy && <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">계산 중...</p>}
          {!busy && allocation && <>
            <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">하루 약 {formatMinutesKorean(Math.round(allocation.plannedMinutes / daysUntilExam))}씩, {daysUntilExam}일 학습 계획</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">기존 일정과 다른 과목의 중요도를 고려해 총 {formatMinutesKorean(allocation.plannedMinutes)}을 배치해요.</p>
            <div className="mt-3 flex flex-col gap-1.5">
              <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">실제로 이렇게 나눠서 넣을게요 ({sessions.length}회)</p>
              {sessions.slice(0, 5).map((session, i) => <p key={session.startsAt} className="text-xs text-slate-600 dark:text-slate-300">{i + 1}차 · {weekdayLabel(session.startsAt)}요일 {toTimeRangeLabel(session.startsAt, session.endsAt)}</p>)}
              {sessions.length > 5 && <p className="text-xs text-slate-400 dark:text-slate-500">외 {sessions.length - 5}회 더</p>}
              {allocation.remainingStudyMinutes > 0 && <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">가용 시간과 피드백을 반영해 예상 학습량 중 {formatMinutesKorean(allocation.remainingStudyMinutes)}은 이번 계획에 포함되지 않았어요.</p>}
              {preview && preview.allocations.length > 1 && <details className="mt-2"><summary className="cursor-pointer text-xs text-sky-600 dark:text-sky-400">함께 배치되는 시험 확인 ({preview.allocations.length}개)</summary>
                {preview.allocations.map((a) => <p key={a.taskId} className="mt-1 text-xs text-slate-500">{a.title} · {formatMinutesKorean(a.plannedMinutes)}</p>)}
              </details>}
            </div>
          </>}
          {!busy && (!preview || error) && <button type="button" onClick={onCalculate} className="mt-3 text-sm font-semibold text-sky-600">계획 다시 계산</button>}
          {preview?.feedback && <p className="mt-3 text-xs text-sky-700 dark:text-sky-300">{preview.feedback.courseId ? exams.find((e) => e.courseId === preview.feedback?.courseId)?.courseName : "전체 과목"} · {preview.feedback.date ?? "전체 기간"} · {preview.feedback.action === "increase" ? "늘리기" : preview.feedback.action === "decrease" ? "줄이기" : "유지"}
            {preview.allocations.map((a) => <span key={a.taskId} className="mt-1 block">{a.title}: {a.plannedMinutes >= a.beforeMinutes ? "+" : "−"}{formatMinutesKorean(Math.abs(a.plannedMinutes - a.beforeMinutes))}</span>)}
          </p>}
          {saved && <p role="status" className="mt-3 text-sm font-semibold text-sky-600 dark:text-sky-400">시간표에 반영했어요. <Link href="/home/calendar" className="underline">캘린더에서 보기</Link></p>}
        </div>}
        {!setupMessage && feedback}
      </div>}
    </div>
    {exam && validHours && preview && <div className="px-4 pb-8 pt-4"><button type="button" onClick={onConfirm} disabled={busy || saved || !!setupMessage} className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60">{busy ? "배치하는 중..." : saved ? "시간표에 반영했어요" : preview.feedback ? "수정된 계획 반영하기" : "시간표에 배치하기"}</button></div>}
  </div>;
}
