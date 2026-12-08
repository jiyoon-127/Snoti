"use client";

import { useEffect, useRef, useState } from "react";
import { UploadIcon, RefreshIcon, HelpCircleIcon, TrashIcon, PencilIcon } from "@/components/ui/icons";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { HelpText } from "@/components/ui/HelpText";
import { TimeSelect } from "@/components/ui/TimeSelect";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";
import { createClient } from "@/lib/supabase/client";
import {
  loadCalendarImports,
  setCalendarAutoSyncEnabled,
  renameCalendarImport,
  deleteCalendarImport,
  countImportCreatedAssignments,
  keepImportCreatedAssignments,
  restoreSkippedImportEvent,
  registerImportedEventAsExam,
  type ImportExamKind,
  dismissImportAssignmentOffer,
  loadPendingImportAssignmentOffers,
  type CalendarImportSummary,
} from "@/lib/supabase/calendarImports";
import { loadCourseSummaries, createAssignmentForScheduleBlock, createNamedCourse, type SavedCourseSummary } from "@/lib/supabase/courses";
import { learnCalendarImportCourseMapping } from "@/lib/supabase/calendarImportCourseMappings";
import { learnCalendarImportTitleAlias } from "@/lib/supabase/calendarImportTitleAliases";
import type { PendingAssignmentCandidate, SkippedImportEvent } from "@/lib/scheduling/syncCalendarImport";
import { guessImportRegisterKind, IMPORT_REGISTER_LABELS, type ImportRegisterKind } from "@/lib/scheduling/importExamGuess";
import { loadSemester, type SemesterInput } from "@/lib/supabase/semesters";

// 캘린더 서비스별로 "구독용 URL"을 어디서 받는지가 다 달라서, 자주 쓰는 것들만 짧게 안내한다.
// 안내 속 주소는 휴대폰에서 길게 눌러 복사하기 어려워서, 눌러서 바로 복사되는 칸으로 보여준다.
// 한 단계는 글자와 { copy, label } 조각을 이어 붙인 것.
type GuideSegment = string | { copy: string; label: string };

const IMPORT_GUIDES: { key: string; title: string; steps: GuideSegment[][] }[] = [
  {
    key: "klms",
    title: "KLMS(학교 강의 캘린더)",
    steps: [
      ["KLMS 로그인 → 캘린더 메뉴 이동"],
      [
        "주소창에 ",
        { copy: "https://klms.kaist.ac.kr/calendar/export.php", label: "klms.kaist.ac.kr/calendar/export.php" },
        " 붙여넣기",
      ],
      ["\"Events to export\"에서 \"전체\"(All) 선택 — \"강좌 관련 일정\"을 고르면 과제 마감일이 빠질 수 있어요"],
      // "다가오는 일정"(Recent / upcoming)으로는 제대로 연동되지 않았다 — 사용자 확인(2026-12-02)으로 "현재와 추후 2달"로 안내.
      ["기간은 \"현재와 추후 2달\" 선택 후 \"달력 URL 가져옴\" 클릭 (\"내보냄\" 아님)"],
      ["나온 URL을 복사해서 위 입력창에 붙여넣기"],
    ],
  },
  {
    key: "google",
    title: "Google 캘린더",
    steps: [
      [{ copy: "https://calendar.google.com", label: "calendar.google.com" }, " 접속"],
      ["왼쪽 \"내 캘린더\"에서 원하는 캘린더에 마우스를 올리고 점 3개(⋮) 클릭 → \"설정 및 공유\""],
      ["\"캘린더 통합\" 항목에서 \"비공개 주소(iCal 형식)\" 링크 복사"],
      ["그 URL을 위 입력창에 붙여넣기"],
    ],
  },
  {
    key: "etc",
    title: "그 외(Outlook, Apple 캘린더 등)",
    steps: [
      ["캘린더 앱/사이트의 설정에서 \"공유\", \"게시\", \"구독\", \"iCal\" 같은 단어 찾기"],
      ["생성된 URL(보통 http(s):// 또는 webcal://로 시작)을 복사해서 위 입력창에 붙여넣기"],
    ],
  },
];

// 누르면 바로 복사되는 주소 칸 — 복사하면 잠깐 "복사됨"으로 바뀐다.
function CopyChip({ copy, label }: { copy: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 복사가 막힌 브라우저 — 글자는 보이니 직접 입력하면 된다.
    }
  }
  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`${label} 복사`}
      className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-sky-100 px-1.5 py-0.5 align-baseline font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
    >
      {copied ? "복사됨 ✓" : label}
      {!copied && <span className="text-[10px] opacity-70">복사</span>}
    </button>
  );
}

type UnmappedCategory = { category: string; exampleTitle: string };
type UnmappedTitleToken = { token: string; exampleTitle: string };

type ImportResult = {
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
  unmappedCategories: UnmappedCategory[];
  unmappedTitleTokens: UnmappedTitleToken[];
  pendingAssignmentCandidates: PendingAssignmentCandidate[];
};

function formatSyncedAt(iso: string | null): string {
  if (!iso) return "아직 동기화 안 함";
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

// 아침 요약 알림의 "📥 가져온 일정 N개, 과제로 등록할지 확인해주세요"를 누르면 이 칸으로 온다.
export const CALENDAR_IMPORT_ANCHOR = "calendar-import";

// 같은 일정이 두 번 뜨지 않게 blockId로 합친다(동기화 결과 + 화면에 들어올 때 불러온 후보).
// KLMS 과목 코드(예: "EE.20001_2026_3")에서 학기·분반을 뗀 앞부분 — "새 과목 만들기" 이름 칸에 미리 채운다.
function defaultCourseName(category: string): string {
  return category.split("_")[0] || category;
}

// "이 일정들, 무슨 과목인가요?(줄임말)"에서 "과목 아님"으로 고른 단어 — 구글 캘린더 개인 일정("점심", "동아리" 등)이
// 전부 질문으로 쌓였다. 이 기기에서는 다시 묻지 않는다(localStorage — 막혀 있으면 이번 화면에서만 숨긴다).
const IGNORED_TITLE_TOKENS_KEY = "snoti:ignored-title-tokens";
const NOT_A_COURSE = "__not_a_course__";

function readIgnoredTitleTokens(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(IGNORED_TITLE_TOKENS_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function rememberIgnoredTitleTokens(tokens: string[]) {
  try {
    const next = readIgnoredTitleTokens();
    tokens.forEach((token) => next.add(token));
    window.localStorage.setItem(IGNORED_TITLE_TOKENS_KEY, JSON.stringify([...next]));
  } catch {
    // 저장이 막혀 있으면 이번 화면에서만 숨긴다.
  }
}

function mergeOffers(
  current: PendingAssignmentCandidate[],
  incoming: PendingAssignmentCandidate[]
): PendingAssignmentCandidate[] {
  const seen = new Set(current.map((item) => item.blockId));
  return [...current, ...incoming.filter((item) => !seen.has(item.blockId))];
}

// 옵트인 원칙(스펙 #13과 동일): 직접 "지금 동기화"를 누르거나, 각 캘린더의 "자동 정기 동기화" 토글을
// 사용자가 직접 켰을 때만 동기화가 일어난다. 토글을 켜지 않으면 자동/백그라운드 동기화는 없다.
export function CalendarImportField() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  // 동기화해둔 캘린더 전체 목록 — 설정 화면에 리스트로 보여준다.
  const [imports, setImports] = useState<CalendarImportSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [syncingItemId, setSyncingItemId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [savingLabelId, setSavingLabelId] = useState<string | null>(null);

  // 방금 가져온 일정 중, 과목 코드는 있는데 아직 어느 과목인지 모르는 것들 — 가져오기 직후에
  // "이거 무슨 과목이에요?" 하고 바로 물어본다. 한 번 고르면 같은 코드의 다른 일정도 자동으로 분류된다.
  const [pendingCategories, setPendingCategories] = useState<UnmappedCategory[]>([]);
  const [courses, setCourses] = useState<SavedCourseSummary[] | null>(null);
  const [savingCategory, setSavingCategory] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  // KLMS 과목 코드로 "새 과목 만들기" — 코드별 입력 중인 이름, 방금 만든 과목(과목 화면으로 가는 링크용).
  // 지운 적 있는데 원본에 아직 있어서 다시 나온 일정(0057) — "다시 추가할까요?"로 먼저 묻는다.
  const [skippedEvents, setSkippedEvents] = useState<SkippedImportEvent[]>([]);
  const [restoringUid, setRestoringUid] = useState<string | null>(null);
  const [registeredAssignments, setRegisteredAssignments] = useState<{ id: string; title: string }[]>([]);
  const [importToDelete, setImportToDelete] = useState<{ id: string; label: string; assignmentCount: number } | null>(
    null
  );
  const [newCourseNames, setNewCourseNames] = useState<Record<string, string>>({});
  const [createdCourses, setCreatedCourses] = useState<{ id: string; name: string }[]>([]);

  // 과목 코드 자체가 없는 캘린더(Google 등)에서, 이름 일치로도 못 찾은 일정들 — 제목 맨 앞
  // 단어를 "줄임말 후보"로 보여주고 과목을 고르게 한다. 한 번 고르면 같은 줄임말이 들어간
  // 다음 일정부터는 자동으로 분류된다.
  const [pendingTitleTokens, setPendingTitleTokens] = useState<UnmappedTitleToken[]>([]);
  const [savingTitleToken, setSavingTitleToken] = useState<string | null>(null);
  const [titleTokenError, setTitleTokenError] = useState<string | null>(null);

  // 과목은 밝혀졌지만 아직 과제로 등록은 안 한 가져온 일정들 — 과목 매핑처럼, 가져오기 직후에
  // "이거 과제로 등록할까요?" 하고 한 번 물어본다(예전엔 묻지 않고 바로 등록했었음).
  // 자동 동기화로 들어와 아직 답하지 않은 후보도 화면에 들어올 때 다시 불러온다.
  const [pendingAssignments, setPendingAssignments] = useState<PendingAssignmentCandidate[]>([]);
  const [savingAssignmentBlockId, setSavingAssignmentBlockId] = useState<string | null>(null);
  // 하루 종일 일정은 마감 시각을 알 수 없어서 등록 전에 고르게 한다 — blockId → "HH:mm"(기본 23:59).
  const [allDayDueTimes, setAllDayDueTimes] = useState<Record<string, string>>({});
  const [assignmentActionError, setAssignmentActionError] = useState<string | null>(null);
  // 후보마다 "과제 / 중간고사 / 기말고사" 중 무엇으로 등록할지 — 고르기 전엔 제목의 시험 단어로 기본값을 정한다.
  const [registerKinds, setRegisterKinds] = useState<Record<string, ImportRegisterKind>>({});
  const [semester, setSemester] = useState<SemesterInput | null>(null);
  // 과목에 이미 다른 시험 날짜가 있을 때 바꿀지 묻는 줄.
  const [examConflict, setExamConflict] = useState<{ blockId: string; kind: ImportExamKind; existingDate: string; dateIso: string } | null>(null);
  const [registeredExams, setRegisteredExams] = useState<string[]>([]);

  async function refreshImports() {
    try {
      const supabase = createClient();
      const result = await loadCalendarImports(supabase);
      setImports(result);
    } catch (error) {
      setListError(error instanceof Error ? error.message : "목록을 불러오지 못했어요.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const result = await loadCalendarImports(supabase);
        if (!cancelled) setImports(result);
      } catch (error) {
        if (!cancelled) {
          setListError(error instanceof Error ? error.message : "목록을 불러오지 못했어요.");
        }
      }
    })();
    // "그냥 '시험'"이 중간인지 기말인지 기본값을 정할 때 학기 기간이 필요하다.
    loadSemester(createClient())
      .then((loaded) => {
        if (!cancelled) setSemester(loaded);
      })
      .catch(() => {});
    (async () => {
      try {
        const supabase = createClient();
        const offers = await loadPendingImportAssignmentOffers(supabase);
        if (cancelled || offers.length === 0) return;
        const courseList = await loadCourseSummaries(supabase);
        if (cancelled) return;
        setCourses((current) => current ?? courseList);
        setPendingAssignments((current) => mergeOffers(current, offers));
        // 알림을 눌러 들어왔으면 후보 목록이 보이게 이 칸까지 내려준다.
        if (window.location.hash === `#${CALENDAR_IMPORT_ANCHOR}`) {
          requestAnimationFrame(() =>
            document.getElementById(CALENDAR_IMPORT_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" })
          );
        }
      } catch {
        // 후보를 못 불러와도 가져오기 기능 자체는 그대로 쓸 수 있으니 조용히 넘어간다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleToggleAutoSync(importId: string, next: boolean) {
    setImports((current) =>
      (current ?? []).map((item) => (item.id === importId ? { ...item, autoSyncEnabled: next } : item))
    );
    setTogglingId(importId);
    try {
      const supabase = createClient();
      await setCalendarAutoSyncEnabled(supabase, importId, next);
    } catch (error) {
      setImports((current) =>
        (current ?? []).map((item) => (item.id === importId ? { ...item, autoSyncEnabled: !next } : item))
      );
      setListError(error instanceof Error ? error.message : "자동 동기화 설정을 저장하지 못했어요.");
    } finally {
      setTogglingId(null);
    }
  }

  function startEditingLabel(item: CalendarImportSummary) {
    setEditingId(item.id);
    setEditingLabel(item.label);
  }

  async function commitLabelEdit(importId: string) {
    const nextLabel = editingLabel.trim();
    setEditingId(null);
    if (!nextLabel) return;

    const previous = (imports ?? []).find((item) => item.id === importId)?.label;
    if (nextLabel === previous) return;

    setImports((current) =>
      (current ?? []).map((item) => (item.id === importId ? { ...item, label: nextLabel } : item))
    );
    setSavingLabelId(importId);
    try {
      const supabase = createClient();
      await renameCalendarImport(supabase, importId, nextLabel);
    } catch (error) {
      setImports((current) =>
        (current ?? []).map((item) =>
          item.id === importId ? { ...item, label: previous ?? item.label } : item
        )
      );
      setListError(error instanceof Error ? error.message : "이름을 바꾸지 못했어요.");
    } finally {
      setSavingLabelId(null);
    }
  }

  // 🗑을 누르면 바로 지우지 않고 확인부터 — 그 캘린더 일정으로 등록한 과제가 있으면 남길지 함께 묻는다.
  async function requestDeleteImport(item: { id: string; label: string }) {
    setListError(null);
    try {
      const assignmentCount = await countImportCreatedAssignments(createClient(), item.id);
      setImportToDelete({ ...item, assignmentCount });
    } catch (error) {
      setListError(error instanceof Error ? error.message : "삭제하지 못했어요.");
    }
  }

  async function handleDeleteImport(importId: string, keepAssignments: boolean) {
    setImportToDelete(null);
    setDeletingId(importId);
    setListError(null);
    try {
      const supabase = createClient();
      // 과제를 남기면 가져오기와의 연결만 끊는다 — 안 끊으면 가져오기를 지울 때 함께 지워진다(0021).
      if (keepAssignments) await keepImportCreatedAssignments(supabase, importId);
      await deleteCalendarImport(supabase, importId);
      setImports((current) => (current ?? []).filter((item) => item.id !== importId));
    } catch (error) {
      setListError(error instanceof Error ? error.message : "삭제하지 못했어요.");
    } finally {
      setDeletingId(null);
    }
  }

  function handleFilePicked(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    setFileName(file.name);
    setUrlInput("");
    setSyncError(null);
    setLastResult(null);

    const reader = new FileReader();
    reader.onload = () => setFileText(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  function handleUrlChange(value: string) {
    setUrlInput(value);
    setFileName(null);
    setFileText(null);
  }

  // 새 캘린더 추가든, 이미 등록된 캘린더의 "지금 동기화" 버튼이든 둘 다 이 함수를 거친다 —
  // /api/calendar/import가 같은 URL/라벨이면 그 calendar_imports 행을 그대로 재사용해서
  // 갱신해주니, 호출하는 쪽은 라벨+URL(또는 파일 내용)만 넘기면 된다.
  async function performSync(label: string, payload: { icsText?: string; sourceUrl?: string }) {
    setSyncError(null);
    const response = await fetch("/api/calendar/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, ...payload }),
    });
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body?.error ?? "동기화에 실패했어요.");
    }
    setLastResult(body);
    await refreshImports();

    const unmapped: UnmappedCategory[] = body.unmappedCategories ?? [];
    const unmappedTokens: UnmappedTitleToken[] = body.unmappedTitleTokens ?? [];
    const assignmentCandidates: PendingAssignmentCandidate[] = body.pendingAssignmentCandidates ?? [];
    setPendingCategories(unmapped);
    const ignored = readIgnoredTitleTokens();
    setPendingTitleTokens(unmappedTokens.filter((item) => !ignored.has(item.token)));
    setPendingAssignments((current) => mergeOffers(assignmentCandidates, current));
    setSkippedEvents(body.skippedEvents ?? []);
    if ((unmapped.length > 0 || unmappedTokens.length > 0 || assignmentCandidates.length > 0) && courses === null) {
      try {
        const supabase = createClient();
        setCourses(await loadCourseSummaries(supabase));
      } catch {
        // 과목 목록을 못 불러와도 동기화 자체는 이미 끝났으니 조용히 무시한다 — 이 경우
        // 과목 지정 질문만 못 띄우고, 나중에 캘린더에서 블록을 직접 열어 지정할 수 있다.
      }
    }
  }

  async function handleSync() {
    if (!fileText && !urlInput.trim()) {
      setSyncError("ICS 파일을 선택하거나 공개 URL을 입력해주세요.");
      return;
    }

    setIsSyncing(true);
    try {
      const label = fileName ?? "공개 URL 캘린더";
      await performSync(label, fileText ? { icsText: fileText } : { sourceUrl: urlInput.trim() });
      setFileName(null);
      setFileText(null);
      setUrlInput("");
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "동기화에 실패했어요.");
    } finally {
      setIsSyncing(false);
    }
  }

  // URL 구독형 캘린더만 다시 가져올 수 있다 — 파일 업로드는 그 자리에 다시 가져올 원본이 없다.
  async function handleSyncItem(item: CalendarImportSummary) {
    if (!item.sourceUrl) return;
    setSyncingItemId(item.id);
    try {
      await performSync(item.label, { sourceUrl: item.sourceUrl });
    } catch (error) {
      setListError(error instanceof Error ? error.message : "동기화에 실패했어요.");
    } finally {
      setSyncingItemId(null);
    }
  }

  // [추가] — 캘린더에 다시 넣고, 원본 주소가 있으면 그 캘린더를 바로 다시 동기화해서 과목 분류·과제 등록 질문이 이어지게.
  async function handleRestoreSkipped(event: SkippedImportEvent) {
    setRestoringUid(event.uid);
    setListError(null);
    try {
      await restoreSkippedImportEvent(createClient(), event);
      const remaining = new Set(skippedEvents.filter((item) => item.uid !== event.uid).map((item) => item.uid));
      setSkippedEvents((current) => current.filter((item) => item.uid !== event.uid));
      const source = (imports ?? []).find((item) => item.id === event.importId);
      if (source?.sourceUrl) {
        await performSync(source.label, { sourceUrl: source.sourceUrl });
        // 다시 동기화하면 [빼기]로 넘긴 일정이 또 돌아오므로, 아직 묻던 것만 남긴다.
        setSkippedEvents((current) => current.filter((item) => remaining.has(item.uid)));
      }
    } catch (error) {
      setListError(error instanceof Error ? error.message : "다시 추가하지 못했어요.");
    } finally {
      setRestoringUid(null);
    }
  }

  // 과목을 지정하면 같은 코드의 가져온 일정에도 과목이 붙는다(learnCalendarImportCourseMapping) — 그 일정들이
  // "과제로 등록할까요?" 후보가 되므로 새로고침하지 않아도 보이게 후보 목록을 다시 불러온다.
  async function assignCategory(category: string, courseId: string) {
    const supabase = createClient();
    await learnCalendarImportCourseMapping(supabase, { externalCategory: category, courseId });
    setPendingCategories((current) => current.filter((item) => item.category !== category));
    const offers = await loadPendingImportAssignmentOffers(supabase).catch(() => []);
    setPendingAssignments((current) => mergeOffers(current, offers));
  }

  async function handleAssignPendingCategory(category: string, courseId: string) {
    if (!courseId) return;
    setSavingCategory(category);
    setCategoryError(null);
    try {
      await assignCategory(category, courseId);
    } catch (error) {
      setCategoryError(error instanceof Error ? error.message : "과목을 지정하지 못했어요.");
    } finally {
      setSavingCategory(null);
    }
  }

  // 등록된 과목이 없거나 목록에 없는 과목이면, KLMS 과목 코드로 이름만 있는 과목을 바로 만든다.
  // 수업 시간·시험 날짜·평가 비율은 비어 있어서, 만든 뒤 과목 화면으로 가는 링크를 보여준다.
  async function handleCreateCourseForCategory(category: string) {
    const name = newCourseNames[category] ?? defaultCourseName(category);
    setSavingCategory(category);
    setCategoryError(null);
    try {
      const supabase = createClient();
      const course = await createNamedCourse(supabase, name);
      await assignCategory(category, course.id);
      setCreatedCourses((current) => [...current, course]);
      setCourses(await loadCourseSummaries(supabase));
    } catch (error) {
      setCategoryError(error instanceof Error ? error.message : "과목을 만들지 못했어요.");
    } finally {
      setSavingCategory(null);
    }
  }

  function ignoreTitleTokens(tokens: string[]) {
    rememberIgnoredTitleTokens(tokens);
    setPendingTitleTokens((current) => current.filter((item) => !tokens.includes(item.token)));
  }

  async function handleAssignPendingTitleToken(token: string, courseId: string) {
    if (!courseId) return;
    if (courseId === NOT_A_COURSE) {
      ignoreTitleTokens([token]);
      return;
    }
    setSavingTitleToken(token);
    setTitleTokenError(null);
    try {
      const supabase = createClient();
      await learnCalendarImportTitleAlias(supabase, { alias: token, courseId });
      setPendingTitleTokens((current) => current.filter((item) => item.token !== token));
    } catch (error) {
      setTitleTokenError(error instanceof Error ? error.message : "과목을 지정하지 못했어요.");
    } finally {
      setSavingTitleToken(null);
    }
  }

  // "과제로 등록" — createAssignmentForScheduleBlock이 과제 생성 + 그 일정의 course_id/assignment_id/
  // tone을 한 번에 맞춰준다(캘린더 일정 상세에서 수동으로 과제 연결할 때 쓰는 것과 같은 함수).
  async function handleConfirmPendingAssignment(candidate: PendingAssignmentCandidate) {
    setSavingAssignmentBlockId(candidate.blockId);
    setAssignmentActionError(null);
    try {
      const supabase = createClient();
      const created = await createAssignmentForScheduleBlock(supabase, {
        blockId: candidate.blockId,
        courseId: candidate.courseId,
        title: candidate.title,
        dueDate: candidate.dueDate,
        ...(candidate.isAllDay ? { dueTime: allDayDueTimes[candidate.blockId] ?? "23:59" } : {}),
      });
      setPendingAssignments((current) => current.filter((item) => item.blockId !== candidate.blockId));
      // 가져온 일정은 과제(마감)가 되고 캘린더에서 사라진다 — 공부 시간은 따로 새로 잡도록 바로 갈 수 있게 모아 둔다.
      setRegisteredAssignments((current) => [...current, { id: created.id, title: created.title }]);
    } catch (error) {
      setAssignmentActionError(error instanceof Error ? error.message : "과제로 등록하지 못했어요.");
    } finally {
      setSavingAssignmentBlockId(null);
    }
  }

  // "아니에요" — 과제로는 안 만들고, 그냥 가져온 개인 일정으로 둔다. 화면에 들어올 때마다 후보를 다시
  // 불러오므로, 다시 묻지 않게 답을 계정에 남긴다(0050 마이그레이션).
  function registerKindOf(candidate: PendingAssignmentCandidate): ImportRegisterKind {
    return registerKinds[candidate.blockId] ?? guessImportRegisterKind(candidate.title, candidate.dueDate, semester);
  }

  // 드롭다운에서 고른 대로 등록 — 과제는 원래대로, 시험은 그 과목의 중간·기말고사 날짜로(일정은 캘린더에 그대로 남는다).
  async function handleRegisterPending(candidate: PendingAssignmentCandidate, overwrite = false) {
    const kind = registerKindOf(candidate);
    if (kind === "assignment") {
      await handleConfirmPendingAssignment(candidate);
      return;
    }
    setSavingAssignmentBlockId(candidate.blockId);
    setAssignmentActionError(null);
    try {
      const result = await registerImportedEventAsExam(createClient(), {
        blockId: candidate.blockId,
        courseId: candidate.courseId,
        kind,
        overwrite,
      });
      if (result.status === "conflict") {
        setExamConflict({ blockId: candidate.blockId, kind, existingDate: result.existingDate, dateIso: result.dateIso });
        return;
      }
      setExamConflict(null);
      setPendingAssignments((current) => current.filter((item) => item.blockId !== candidate.blockId));
      const courseName = courses?.find((course) => course.id === candidate.courseId)?.name;
      setRegisteredExams((current) => [
        ...current,
        `${courseName ? `[${courseName}] ` : ""}${kind === "midterm" ? "중간고사" : "기말고사"} · ${formatKoreanDateWithWeekday(result.dateIso)}`,
      ]);
    } catch (error) {
      setAssignmentActionError(error instanceof Error ? error.message : "시험으로 등록하지 못했어요.");
    } finally {
      setSavingAssignmentBlockId(null);
    }
  }

  async function handleDismissPendingAssignment(blockId: string) {
    setSavingAssignmentBlockId(blockId);
    setAssignmentActionError(null);
    try {
      await dismissImportAssignmentOffer(createClient(), blockId);
      setPendingAssignments((current) => current.filter((item) => item.blockId !== blockId));
    } catch (error) {
      setAssignmentActionError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setSavingAssignmentBlockId(null);
    }
  }

  return (
    <div
      id={CALENDAR_IMPORT_ANCHOR}
      className="scroll-mt-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">캘린더 가져오기</p>
        <button
          type="button"
          onClick={() => setShowGuide((prev) => !prev)}
          aria-label="캘린더 가져오는 법 안내"
          aria-expanded={showGuide}
          className="text-slate-300 dark:text-slate-600"
        >
          <HelpCircleIcon className="h-5 w-5" />
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        다른 캘린더 일정을 가져와, 그 시간은 피해서 공부를 넣어요
      </p>

      {showGuide && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
          {IMPORT_GUIDES.map((guide) => (
            <div key={guide.key}>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{guide.title}</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                {guide.steps.map((step, index) => (
                  <li key={index} className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {step.map((segment, segmentIndex) =>
                      typeof segment === "string" ? (
                        <span key={segmentIndex}>{segment}</span>
                      ) : (
                        <CopyChip key={segmentIndex} copy={segment.copy} label={segment.label} />
                      )
                    )}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300"
      >
        <UploadIcon className="h-4 w-4" />
        {fileName ?? "ICS 파일 선택"}
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".ics,text/calendar"
        hidden
        onChange={(event) => handleFilePicked(event.target.files)}
      />

      <input
        value={urlInput}
        onChange={(event) => handleUrlChange(event.target.value)}
        placeholder="또는 공개 ICS URL 붙여넣기"
        className="mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
      />

      <button
        type="button"
        onClick={handleSync}
        disabled={isSyncing || (!fileText && !urlInput.trim())}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        <RefreshIcon className="h-4 w-4" />
        {isSyncing ? "동기화 중..." : "지금 동기화"}
      </button>

      {syncError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{syncError}</p>}
      {lastResult && (
        <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
          {lastResult.importedCount}개 일정을 가져왔어요 (신규 {lastResult.createdCount} · 갱신{" "}
          {lastResult.updatedCount} · 삭제 {lastResult.removedCount})
        </p>
      )}

      {pendingCategories.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-sky-50 dark:bg-sky-500/10 p-3">
          <HelpText
            className=""
            size="xs"
            textClassName="font-semibold text-sky-700 dark:text-sky-300"
            text="이 일정들, 무슨 과목인가요?"
            more="과목을 고르거나 새로 만들어 두면 같은 과목의 다른 일정도 자동으로 분류돼요."
          />
          {courses === null ? (
            <p className="text-xs text-sky-600 dark:text-sky-400">과목 목록 불러오는 중...</p>
          ) : (
            pendingCategories.map((item) => (
              <div key={item.category} className="flex flex-col gap-1.5 rounded-lg bg-white/70 p-2 dark:bg-slate-900/50">
                <span className="line-clamp-2 break-words text-xs text-slate-600 dark:text-slate-300">{item.exampleTitle}</span>
                <div className="flex items-center gap-2">
                  {courses.length > 0 && (
                    <select
                      defaultValue=""
                      disabled={savingCategory === item.category}
                      onChange={(event) => handleAssignPendingCategory(item.category, event.target.value)}
                      aria-label={`${item.exampleTitle} 과목`}
                      className="w-full min-w-0 rounded-lg border border-sky-200 dark:border-sky-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none disabled:opacity-60"
                    >
                      <option value="" disabled>
                        과목 선택
                      </option>
                      {courses.map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={newCourseNames[item.category] ?? defaultCourseName(item.category)}
                    onChange={(event) =>
                      setNewCourseNames((current) => ({ ...current, [item.category]: event.target.value }))
                    }
                    disabled={savingCategory === item.category}
                    aria-label="새 과목 이름"
                    placeholder="새 과목 이름"
                    className="min-w-0 flex-1 rounded-lg border border-sky-200 dark:border-sky-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => handleCreateCourseForCategory(item.category)}
                    disabled={savingCategory === item.category}
                    className="shrink-0 rounded-lg bg-sky-500 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {savingCategory === item.category ? "만드는 중..." : "새 과목 만들기"}
                  </button>
                </div>
              </div>
            ))
          )}
          {categoryError && <p className="text-xs text-rose-600 dark:text-rose-400">{categoryError}</p>}
        </div>
      )}

      {registeredExams.length > 0 && (
        <div className="mt-3 flex flex-col gap-1 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">시험으로 등록했어요</p>
          {registeredExams.map((label) => (
            <p key={label} className="line-clamp-2 break-words text-xs text-emerald-800 dark:text-emerald-200">
              {label}
            </p>
          ))}
        </div>
      )}

      {registeredAssignments.length > 0 && (
        <div className="mt-3 flex flex-col gap-1.5 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            과제로 등록했어요. 공부 시간은 새로 잡아요
          </p>
          {registeredAssignments.map((assignment) => (
            <a
              key={assignment.id}
              href={`/assignments/${assignment.id}/place`}
              className="flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <span className="min-w-0 line-clamp-2 break-words">{assignment.title}</span>
              <span className="shrink-0 font-semibold underline">공부 시간 잡기 →</span>
            </a>
          ))}
        </div>
      )}

      {createdCourses.length > 0 && (
        <div className="mt-3 flex flex-col gap-1 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            새 과목을 만들었어요. 수업 시간·시험 날짜·평가 비율은 비어 있어요
          </p>
          {createdCourses.map((course) => (
            <a
              key={course.id}
              href={`/semester/course/${course.id}`}
              className="text-xs font-semibold text-emerald-700 underline dark:text-emerald-300"
            >
              {course.name} — 수업 시간·시험 날짜 채우기 →
            </a>
          ))}
          <a
            href="/semester/timetable"
            className="text-xs font-semibold text-emerald-700 underline dark:text-emerald-300"
          >
            시간표 사진으로 수업 시간 한 번에 채우기 →
          </a>
        </div>
      )}

      {pendingTitleTokens.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 p-3">
          <HelpText
            className=""
            size="xs"
            textClassName="font-semibold text-amber-700 dark:text-amber-300"
            text="이 일정들, 무슨 과목인가요?"
            more="과목 이름이 줄임말로 적혀 있는 것 같아요. 한 번 골라 두면 같은 줄임말이 들어간 다음 일정도 자동으로 분류돼요."
          />
          {courses === null ? (
            <p className="text-xs text-amber-600 dark:text-amber-400">과목 목록 불러오는 중...</p>
          ) : courses.length === 0 ? (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              아직 등록된 과목이 없어요. 학기 탭에서 과목을 먼저 추가해주세요.
            </p>
          ) : (
            <>
              {/* 일정 제목을 위에, 고르는 칸을 아래에 — 같은 줄에 두면 긴 과목 이름 때문에 드롭다운이 넓어져 제목이 안 보였다. */}
              {pendingTitleTokens.map((item) => (
                <div key={item.token} className="flex flex-col gap-1 rounded-lg bg-white/70 p-2 dark:bg-slate-900/50">
                  <span className="line-clamp-2 break-words text-xs text-slate-600 dark:text-slate-300">{item.exampleTitle}</span>
                  <select
                    defaultValue=""
                    disabled={savingTitleToken === item.token}
                    onChange={(event) => handleAssignPendingTitleToken(item.token, event.target.value)}
                    aria-label={`${item.exampleTitle} 과목`}
                    className="w-full min-w-0 rounded-lg border border-amber-200 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none disabled:opacity-60"
                  >
                    <option value="" disabled>
                      과목 선택
                    </option>
                    <option value={NOT_A_COURSE}>과목 아님</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              <button
                type="button"
                onClick={() => ignoreTitleTokens(pendingTitleTokens.map((item) => item.token))}
                className="self-end text-xs font-semibold text-amber-700 underline dark:text-amber-300"
              >
                모두 과목 아님
              </button>
            </>
          )}
          {titleTokenError && <p className="text-xs text-rose-600 dark:text-rose-400">{titleTokenError}</p>}
        </div>
      )}

      {/* 지운 일정이 다시 나왔을 때 — "과제로 등록할까요?"보다 먼저 묻는다. [빼기]·[모두 삭제]는 계속 빼 둔다. */}
      {skippedEvents.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
          <HelpText
            className=""
            size="xs"
            textClassName="font-semibold text-slate-700 dark:text-slate-200"
            text="지난번에 지운 일정이에요. 다시 추가할까요?"
            more="원본 캘린더에는 아직 있어서 다시 나왔어요. 추가하지 않으면 다음 동기화 때도 넣지 않아요."
          />
          {skippedEvents.map((event) => (
            <div key={event.uid} className="flex items-center gap-2 rounded-lg bg-white/70 p-2 dark:bg-slate-900/50">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 break-words text-xs font-semibold text-slate-700 dark:text-slate-200">{event.title}</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {formatKoreanDateWithWeekday(new Date(Date.parse(event.startsAt) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRestoreSkipped(event)}
                disabled={restoringUid !== null}
                className="shrink-0 rounded-lg bg-sky-500 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-60"
              >
                {restoringUid === event.uid ? "추가 중..." : "추가"}
              </button>
              <button
                type="button"
                onClick={() => setSkippedEvents((current) => current.filter((item) => item.uid !== event.uid))}
                disabled={restoringUid !== null}
                className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500 disabled:opacity-60 dark:border-slate-700 dark:text-slate-400"
              >
                빼기
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setSkippedEvents([])}
            disabled={restoringUid !== null}
            className="self-end text-xs font-semibold text-slate-600 underline disabled:opacity-60 dark:text-slate-300"
          >
            모두 삭제
          </button>
        </div>
      )}

      {pendingAssignments.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-violet-50 dark:bg-violet-500/10 p-3">
          <HelpText
            className=""
            size="xs"
            textClassName="font-semibold text-violet-700 dark:text-violet-300"
            text="이 일정들, 과제나 시험으로 등록할까요?"
            more="과제로 등록하면 '다가오는 과제'에도 뜨고 완료 체크도 할 수 있어요. 시험으로 등록하면 그 과목의 중간·기말고사 날짜가 되고, 일정은 캘린더에 그대로 남아요."
          />
          {pendingAssignments.map((candidate) => {
            const courseName = courses?.find((course) => course.id === candidate.courseId)?.name ?? "";
            return (
              <div key={candidate.blockId} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 line-clamp-2 break-words text-xs text-slate-600 dark:text-slate-300">
                  {courseName ? `[${courseName}] ` : ""}
                  {candidate.title}
                </span>
                <button
                  type="button"
                  onClick={() => handleDismissPendingAssignment(candidate.blockId)}
                  disabled={savingAssignmentBlockId === candidate.blockId}
                  className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-500 dark:text-slate-400 disabled:opacity-60"
                >
                  아니에요
                </button>
                <select
                  aria-label="무엇으로 등록할지"
                  value={registerKindOf(candidate)}
                  onChange={(event) => {
                    setRegisterKinds((current) => ({ ...current, [candidate.blockId]: event.target.value as ImportRegisterKind }));
                    if (examConflict?.blockId === candidate.blockId) setExamConflict(null);
                  }}
                  disabled={savingAssignmentBlockId === candidate.blockId}
                  className="shrink-0 rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-xs font-semibold text-violet-700 outline-none disabled:opacity-60 dark:border-violet-500/30 dark:bg-slate-900 dark:text-violet-300"
                >
                  {(Object.keys(IMPORT_REGISTER_LABELS) as ImportRegisterKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {IMPORT_REGISTER_LABELS[kind]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleRegisterPending(candidate)}
                  disabled={savingAssignmentBlockId === candidate.blockId}
                  className="shrink-0 rounded-lg bg-violet-500 px-2 py-1 text-xs font-bold text-white disabled:opacity-60"
                >
                  {savingAssignmentBlockId === candidate.blockId ? "등록 중..." : "등록"}
                </button>
              </div>
              {examConflict?.blockId === candidate.blockId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-2 py-1.5 dark:bg-amber-500/10">
                  <span className="text-xs text-amber-800 dark:text-amber-200">
                    이미 {examConflict.kind === "midterm" ? "중간고사" : "기말고사"} 날짜({formatKoreanDateWithWeekday(examConflict.existingDate)})가 있어요.{" "}
                    {formatKoreanDateWithWeekday(examConflict.dateIso)}로 바꿀까요?
                  </span>
                  <span className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExamConflict(null)}
                      className="rounded-lg border border-amber-200 px-2 py-1 text-xs font-semibold text-amber-700 dark:border-amber-500/30 dark:text-amber-300"
                    >
                      그대로 두기
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRegisterPending(candidate, true)}
                      disabled={savingAssignmentBlockId === candidate.blockId}
                      className="rounded-lg bg-amber-500 px-2 py-1 text-xs font-bold text-white disabled:opacity-60"
                    >
                      바꾸기
                    </button>
                  </span>
                </div>
              )}
              {candidate.isAllDay && registerKindOf(candidate) === "assignment" && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/70 px-2 py-1 dark:bg-slate-900/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    하루 종일 일정이에요 · {formatKoreanDateWithWeekday(candidate.dueDate)} 마감 시각
                  </span>
                  <TimeSelect
                    value={allDayDueTimes[candidate.blockId] ?? "23:59"}
                    onChange={(next) => setAllDayDueTimes((current) => ({ ...current, [candidate.blockId]: next }))}
                  />
                </div>
              )}
              </div>
            );
          })}
          {assignmentActionError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{assignmentActionError}</p>
          )}
        </div>
      )}

      {imports && imports.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">동기화한 캘린더</p>
          {imports.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                {editingId === item.id ? (
                  <input
                    autoFocus
                    value={editingLabel}
                    onChange={(event) => setEditingLabel(event.target.value)}
                    onBlur={() => commitLabelEdit(item.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                    }}
                    className="w-full rounded-lg border border-sky-300 dark:border-sky-600 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startEditingLabel(item)}
                    className="flex items-center gap-1 truncate text-left"
                  >
                    <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {item.label}
                    </span>
                    <PencilIcon className="h-3 w-3 shrink-0 text-slate-300 dark:text-slate-600" />
                  </button>
                )}
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                  마지막 동기화 {formatSyncedAt(item.lastSyncedAt)}
                </p>
              </div>
              {item.sourceUrl && (
                <button
                  type="button"
                  onClick={() => handleSyncItem(item)}
                  disabled={syncingItemId === item.id}
                  aria-label={`${item.label} 지금 동기화`}
                  className="shrink-0 text-slate-400 dark:text-slate-500 disabled:opacity-40"
                >
                  <RefreshIcon className={`h-4 w-4 ${syncingItemId === item.id ? "animate-spin" : ""}`} />
                </button>
              )}
              {item.sourceUrl && (
                <ToggleSwitch
                  checked={item.autoSyncEnabled}
                  onChange={(next) => handleToggleAutoSync(item.id, next)}
                  label={`${item.label} 자동 정기 동기화`}
                />
              )}
              {(togglingId === item.id || savingLabelId === item.id) && (
                <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">저장 중</span>
              )}
              <button
                type="button"
                onClick={() => requestDeleteImport(item)}
                disabled={deletingId === item.id}
                aria-label={`${item.label} 삭제`}
                className="shrink-0 text-slate-300 dark:text-slate-600 disabled:opacity-40"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
          {imports.some((item) => item.sourceUrl) && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              자동 정기 동기화를 켜두면 매일 한 번씩 알아서 다시 불러와요
            </p>
          )}
        </div>
      )}
      {listError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{listError}</p>}

      {importToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6"
          onClick={() => setImportToDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-import-title"
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-6 dark:bg-slate-900"
          >
            <h2 id="delete-import-title" className="text-lg font-bold text-slate-900 dark:text-slate-50">
              &lsquo;{importToDelete.label}&rsquo; 가져오기를 지울까요?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              가져온 일정이 스노티에서 지워져요. 원래 캘린더는 그대로예요.
            </p>
            {importToDelete.assignmentCount > 0 && (
              <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                이 캘린더 일정으로 등록한 과제 {importToDelete.assignmentCount}개는 어떻게 할까요?
              </p>
            )}
            <div className="mt-5 flex flex-col gap-2">
              {importToDelete.assignmentCount > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleDeleteImport(importToDelete.id, true)}
                    className="rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
                  >
                    과제는 남기고 지우기
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteImport(importToDelete.id, false)}
                    className="rounded-xl border border-rose-200 py-3 text-sm font-semibold text-rose-600 dark:border-rose-500/30 dark:text-rose-400"
                  >
                    과제도 함께 지우기
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleDeleteImport(importToDelete.id, false)}
                  className="rounded-xl bg-rose-500 py-3 text-sm font-bold text-white"
                >
                  지우기
                </button>
              )}
              <button
                type="button"
                onClick={() => setImportToDelete(null)}
                className="py-2 text-sm font-semibold text-slate-500 dark:text-slate-400"
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
