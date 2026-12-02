import { TONE_GRID_STYLES } from "@/components/features/schedule/toneStyles";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateOnly, toHourKst, scheduleBlockDisplayTitle, type WeekDayInfo } from "@/lib/scheduling/format";
import { COURSE_COLOR_COUNT } from "@/lib/scheduling/courseColors";
import {
  allDaySegmentsAt,
  isAllDayBlock,
  segmentsAt,
  timeSlotsFor,
  type CellSegment,
} from "@/components/features/schedule/weekGridLayout";
import type { DeletedCalendarBlock } from "@/components/features/schedule/DeletedScheduleCard";

// 과목·정기 일정이 없는 일정(가져온 개인 일정, 과목 없는 공부)의 색 — 범례에도 "개인 일정"으로 보여준다.
const PERSONAL_DOT_CLASS = "bg-sky-400";

// 요일 7칸을 한 화면에 다 넣다 보니 칸 하나가 너무 좁아서, 제목을 글자 1~2자만 보여주다 잘리는
// 게 오히려 안 보이느니만 못했다(피드백) — 그래서 제목 텍스트는 포기하고, 대신 과목·정기 일정마다
// 고유한 색을 입혀서 "이 날 뭐가 있는지"를 색만으로 한눈에 구분할 수 있게 했다. 둘 다 없는 일정
// (가져온 개인 일정 등)은 기존 톤 색(TONE_GRID_STYLES)을 그대로 쓴다 — 개인 일정은 하늘색으로
// 고정이라(toneStyles.ts), 아래 팔레트에는 일부러 하늘색을 빼서 과목·정기 일정이 개인 일정과
// 같은 색을 받는 일이 없게 한다.
// `dot`은 범례의 작은 원 배경색 — border 문자열에서 "border-"를 "bg-"로 바꿔 즉석에서 만들 수도
// 있어 보이지만, 그렇게 "런타임에 문자열을 조합"해서 만든 클래스 이름은 Tailwind가 빌드 시점에
// 소스 코드를 훑어서 어떤 클래스가 쓰였는지 찾는 방식과 안 맞는다 — teal/fuchsia의 "bg-*-400"은
// 코드 어디에도 그 글자 그대로 적힌 적이 없어서(다른 색은 우연히 다른 화면에 그 글자가 있어서
// 운 좋게 걸렸을 뿐), 실제로는 스타일이 아예 안 만들어져 점이 투명하게 보이는 버그가 있었다.
// 그래서 각 색의 dot 클래스를 여기 배열에 "글자 그대로" 다 적어서, 모든 색이 확실히 빌드되게 한다.
const COURSE_COLOR_PALETTE: { border: string; bg: string; dot: string }[] = [
  { border: "border-rose-400", bg: "bg-rose-200 dark:bg-rose-500/40", dot: "bg-rose-400" },
  { border: "border-amber-400", bg: "bg-amber-200 dark:bg-amber-500/40", dot: "bg-amber-400" },
  { border: "border-emerald-400", bg: "bg-emerald-200 dark:bg-emerald-500/40", dot: "bg-emerald-400" },
  { border: "border-violet-400", bg: "bg-violet-200 dark:bg-violet-500/40", dot: "bg-violet-400" },
  // 인디고·청록은 개인 일정의 하늘색과 헷갈려서(색 검사: 하늘색과 ΔE 13.5·12.1, 15 미만) 빼고 라임을 넣었다(2026-12-02).
  { border: "border-lime-400", bg: "bg-lime-200 dark:bg-lime-500/40", dot: "bg-lime-400" },
  { border: "border-orange-400", bg: "bg-orange-200 dark:bg-orange-500/40", dot: "bg-orange-400" },
  { border: "border-fuchsia-400", bg: "bg-fuchsia-200 dark:bg-fuchsia-500/40", dot: "bg-fuchsia-400" },
];

// 학기 탭 과목 카드랑 같은 색이 나와야 하므로, 거기와 똑같이 courses.created_at 순서로 매긴
// 인덱스(courseColorIndexById, 상위에서 courseColors.ts로 계산해 내려줌)를 그대로 쓴다. 혹시
// 그 맵에 없는 과목이면(예: 목록이 아직 안 불러와졌을 때) 그 사이에도 색이 비어 보이지 않게
// id를 해시해서 임시로 채운다.
function fallbackColorIndex(courseId: string): number {
  let hash = 0;
  for (let index = 0; index < courseId.length; index += 1) {
    hash = (hash * 31 + courseId.charCodeAt(index)) % COURSE_COLOR_COUNT;
  }
  return hash;
}

function resolveCourseColorIndex(courseId: string, courseColorIndexById: Map<string, number>): number {
  return courseColorIndexById.get(courseId) ?? fallbackColorIndex(courseId);
}

function courseDotClass(courseId: string, courseColorIndexById: Map<string, number>): string {
  return COURSE_COLOR_PALETTE[resolveCourseColorIndex(courseId, courseColorIndexById)].dot;
}

// 날짜별로 그 날 마감인 과목 id들을 모아둔다(과목당 한 번만 — 같은 과목 과제가 같은 날 여러 개여도
// 동그라미는 하나만).
function deadlineCourseIdsByDate(deadlines: { dateIso: string; courseId: string }[]): Map<string, string[]> {
  const byDate = new Map<string, string[]>();
  for (const { dateIso, courseId } of deadlines) {
    const existing = byDate.get(dateIso) ?? [];
    if (!existing.includes(courseId)) existing.push(courseId);
    byDate.set(dateIso, existing);
  }
  return byDate;
}

// 칸 높이(h-7 = 28px)와 줄 사이 간격(gap-1.5 = 6px) — 다음 칸으로 이어지는 조각은 간격까지 덮어 한 막대처럼 보이게.
const CELL_HEIGHT_PX = 28;
const ROW_GAP_PX = 6;
// 0분짜리(마감 표시)나 아주 짧은 일정도 눌러서 열 수 있게 최소 높이를 둔다.
const MIN_SEGMENT_PX = 4;

function GridCell({
  segments,
  courseColorIndexById,
  onSelect,
}: {
  segments: CellSegment<UiScheduleBlock>[];
  courseColorIndexById: Map<string, number>;
  onSelect: (block: UiScheduleBlock) => void;
}) {
  return (
    <div className="relative h-7">
      {segments.map(({ block, topFraction, bottomFraction, startsHere, endsHere }) => {
        // 과목 일정이면 과목 id로, 정기 일정(과외·동아리 등)이면 routine id로 색을 고른다 — 둘 다
        // courseColorIndexById 한 맵 안에 같이 들어있다(courseColors.ts, 과목 뒤에 정기 일정이 이어짐).
        const legendId = block.courseId ?? block.routineId ?? null;
        const style = legendId
          ? COURSE_COLOR_PALETTE[resolveCourseColorIndex(legendId, courseColorIndexById)]
          : TONE_GRID_STYLES[block.tone];
        const top = topFraction * CELL_HEIGHT_PX;
        const height = Math.max(
          MIN_SEGMENT_PX,
          (bottomFraction - topFraction) * CELL_HEIGHT_PX + (endsHere ? 0 : ROW_GAP_PX)
        );
        // 칸이 너무 좁아서 글자는 어차피 안 보이니, 색 막대로만 보여주고 제목은 aria-label로만 남긴다.
        return (
          <button
            key={block.id}
            type="button"
            onClick={() => onSelect(block)}
            aria-label={startsHere ? scheduleBlockDisplayTitle(block) : `${scheduleBlockDisplayTitle(block)} (이어짐)`}
            className={`absolute inset-x-0 block w-full border-l-4 ${startsHere ? "rounded-t-md" : ""} ${
              endsHere ? "rounded-b-md" : ""
            } ${style.border} ${style.bg}`}
            style={{ top, height }}
          />
        );
      })}
    </div>
  );
}

// 색 막대만으로는 "이 색이 무슨 과목/정기 일정인지"를 외워야 해서, 지금 이 주에 실제로 보이는
// 것만 작게 범례로 보여준다 — 전체 목록을 따로 안 불러오고 blocks에 이미 들어있는 이름을 그대로
// 쓴다. 정기 일정은 courseName이 없는 대신, block.title 자체가 생성 시점에 그 정기 일정 이름으로
// 저장돼 있어서(6.9절) title을 그대로 쓰면 된다.
//
// 정렬: 과목(수업)을 먼저, 정기 일정(과외 등)은 뒤로 보낸다(피드백 — 수업이 아닌 일정은 덜 중요하니
// 뒤에 나오면 좋겠다). 같은 그룹 안에서는 그 주에 가장 이른 시작 시각(blocks가 이미 그 주 범위만
// 담고 있어 월요일부터의 첫 등장 시각과 같다) 순으로 — 캘린더에서 시간상 먼저 보이는 과목이 범례
// 에서도 먼저 나오게 한다.
function courseLegendFrom(blocks: UiScheduleBlock[]): { id: string; name: string }[] {
  const infoById = new Map<string, { name: string; isCourse: boolean; earliestStartsAt: string }>();
  for (const block of blocks) {
    const id = block.courseId ?? block.routineId ?? null;
    const name = block.courseId ? block.courseName : block.routineId ? block.title : undefined;
    if (!id || !name) continue;

    const existing = infoById.get(id);
    if (!existing || block.startsAt < existing.earliestStartsAt) {
      infoById.set(id, { name, isCourse: Boolean(block.courseId), earliestStartsAt: block.startsAt });
    }
  }

  return Array.from(infoById, ([id, info]) => ({ id, ...info }))
    .sort((a, b) => {
      if (a.isCourse !== b.isCourse) return a.isCourse ? -1 : 1;
      return a.earliestStartsAt.localeCompare(b.earliestStartsAt);
    })
    .map(({ id, name }) => ({ id, name }));
}

export function WeekGrid({
  weekDays,
  blocks,
  courseColorIndexById = new Map(),
  courseDeadlines = [],
  onSelectBlock,
  deletedBlocks = [],
  restoringIds = new Set(),
  onUndo = () => {},
}: {
  weekDays: WeekDayInfo[];
  blocks: UiScheduleBlock[];
  // 학기 탭 과목/정기 일정 카드와 같은 색 순서를 쓰기 위해 상위(캘린더 페이지)에서 내려준다 —
  // courseColors.ts. 키는 과목 id와 정기 일정(routine) id가 섞여 있다.
  courseColorIndexById?: Map<string, number>;
  // 그 주에 마감인 과제들의 (날짜, 과목id) — 날짜 칸 아래에 그 과목 색 동그라미로 표시한다.
  courseDeadlines?: { dateIso: string; courseId: string }[];
  onSelectBlock: (block: UiScheduleBlock) => void;
  deletedBlocks?: DeletedCalendarBlock[];
  restoringIds?: Set<string>;
  onUndo?: (id: string) => void;
}) {
  const courseLegend = courseLegendFrom(blocks);
  const hasPersonal = blocks.some((block) => !block.courseId && !block.routineId);
  const deadlinesByDate = deadlineCourseIdsByDate(courseDeadlines);
  // 하루 종일 일정은 그 주에 보이는 가장 이른 칸부터 가장 늦은 칸까지 세로 막대로(allDaySegmentsAt).
  // 시간 범위는 하루 종일 일정을 빼고 계산한다 — 안 빼면 0시부터로 늘어났다.
  const allDayBlocks = blocks.filter(isAllDayBlock);
  const timedBlocks = blocks.filter((block) => !isAllDayBlock(block));
  const timeSlots = timeSlotsFor([...timedBlocks, ...deletedBlocks.filter((block) => !isAllDayBlock(block))]);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[320px]">
        <div className="flex">
          <div className="w-8 shrink-0" />
          {weekDays.map((day) => {
            const deadlineCourseIds = deadlinesByDate.get(day.dateIso) ?? [];
            return (
              <div key={day.dateIso} className="flex-1 text-center">
                <p className="text-xs text-slate-400 dark:text-slate-500">{day.label}</p>
                {day.isToday ? (
                  <span className="mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white">
                    {day.date}
                  </span>
                ) : (
                  <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-50">
                    {day.date}
                  </p>
                )}
                <div className="mt-0.5 flex h-1.5 items-center justify-center gap-0.5">
                  {deadlineCourseIds.slice(0, 3).map((courseId) => (
                    <span
                      key={courseId}
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${courseDotClass(courseId, courseColorIndexById)}`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-col gap-1.5">
          {timeSlots.map((hour) => (
            <div key={hour} className="flex items-center gap-1">
              <div className="w-8 shrink-0 text-xs text-slate-300 dark:text-slate-600">{hour}</div>
              {weekDays.map((day) => (
                <div key={day.dateIso} className="min-w-0 flex-1">
                  <GridCell
                    // 하루 종일 막대를 먼저(뒤쪽에) 깔고, 시각이 있는 일정을 그 위에 그린다.
                    segments={[
                      ...allDaySegmentsAt(allDayBlocks, day.dateIso, hour, timeSlots),
                      ...segmentsAt(timedBlocks, day.dateIso, hour),
                    ]}
                    courseColorIndexById={courseColorIndexById}
                    onSelect={onSelectBlock}
                  />
                  {deletedBlocks.filter((block) => toDateOnly(block.startsAt) === day.dateIso && toHourKst(block.startsAt) === hour).map((block) => (
                    <button key={block.id} type="button" disabled={restoringIds.has(block.deletionId)}
                      onClick={() => onUndo(block.deletionId)} aria-label={`${scheduleBlockDisplayTitle(block)} 삭제 되돌리기`}
                      className="mt-1 flex min-h-11 w-full flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-100 text-slate-500 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                      <span className="text-[10px] opacity-50 line-through">삭제됨</span>
                      <span className="text-base" aria-hidden="true">↶</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>

        {(courseLegend.length > 0 || hasPersonal) && (
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-dashed border-slate-100 dark:border-slate-800 pt-2">
            {courseLegend.map((course) => (
              <span
                key={course.id}
                className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${courseDotClass(course.id, courseColorIndexById)}`}
                />
                {course.name}
              </span>
            ))}
            {hasPersonal && (
              <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PERSONAL_DOT_CLASS}`} />
                개인 일정
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
