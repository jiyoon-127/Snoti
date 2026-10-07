import { TONE_GRID_STYLES } from "@/components/features/schedule/toneStyles";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateOnly, toHourKst, scheduleBlockDisplayTitle, type WeekDayInfo } from "@/lib/scheduling/format";
import { COURSE_COLOR_COUNT } from "@/lib/scheduling/courseColors";

// 대표 시간대 9~21시를 매시간 단위로 보여준다 (그 주에 실제 존재하는 시간대만 계산하는 대신,
// 디자인이 깨지지 않는 선에서 단순하게 넓은 고정 범위를 쓰기로 함)
const TIME_SLOTS = Array.from({ length: 13 }, (_, index) => 9 + index);

// 요일 7칸을 한 화면에 다 넣다 보니 칸 하나가 너무 좁아서, 제목을 글자 1~2자만 보여주다 잘리는
// 게 오히려 안 보이느니만 못했다(피드백) — 그래서 제목 텍스트는 포기하고, 대신 과목마다 고유한
// 색을 입혀서 "이 날 뭐가 있는지"를 색만으로 한눈에 구분할 수 있게 했다. 과목이 없는 일정(가져온
// 개인 일정, 정기 일정 등)은 기존 톤 색(TONE_GRID_STYLES)을 그대로 쓴다.
const COURSE_COLOR_PALETTE: { border: string; bg: string }[] = [
  { border: "border-rose-400", bg: "bg-rose-200 dark:bg-rose-500/40" },
  { border: "border-amber-400", bg: "bg-amber-200 dark:bg-amber-500/40" },
  { border: "border-emerald-400", bg: "bg-emerald-200 dark:bg-emerald-500/40" },
  { border: "border-violet-400", bg: "bg-violet-200 dark:bg-violet-500/40" },
  { border: "border-sky-400", bg: "bg-sky-200 dark:bg-sky-500/40" },
  { border: "border-orange-400", bg: "bg-orange-200 dark:bg-orange-500/40" },
  { border: "border-teal-400", bg: "bg-teal-200 dark:bg-teal-500/40" },
  { border: "border-fuchsia-400", bg: "bg-fuchsia-200 dark:bg-fuchsia-500/40" },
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
  return COURSE_COLOR_PALETTE[resolveCourseColorIndex(courseId, courseColorIndexById)].border.replace(
    "border-",
    "bg-"
  );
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

function findBlock(
  blocks: UiScheduleBlock[],
  dateIso: string,
  hour: number
): UiScheduleBlock | undefined {
  return blocks.find(
    (block) => toDateOnly(block.startsAt) === dateIso && toHourKst(block.startsAt) === hour
  );
}

function GridCell({
  block,
  courseColorIndexById,
  onSelect,
}: {
  block: UiScheduleBlock | undefined;
  courseColorIndexById: Map<string, number>;
  onSelect: (block: UiScheduleBlock) => void;
}) {
  if (!block) return <div className="h-7" />;

  const style = block.courseId
    ? COURSE_COLOR_PALETTE[resolveCourseColorIndex(block.courseId, courseColorIndexById)]
    : TONE_GRID_STYLES[block.tone];

  // 칸이 너무 좁아서 글자는 어차피 안 보이니, 색 막대로만 보여주고 제목은 aria-label로만 남긴다.
  return (
    <button
      type="button"
      onClick={() => onSelect(block)}
      aria-label={scheduleBlockDisplayTitle(block)}
      className={`block h-7 w-full rounded-md border-l-4 ${style.border} ${style.bg}`}
    />
  );
}

// 색 막대만으로는 "이 색이 무슨 과목인지"를 외워야 해서, 지금 이 주에 실제로 보이는 과목만
// 작게 범례로 보여준다 — 전체 과목 목록을 따로 안 불러오고 blocks에 이미 들어있는 courseName을
// 그대로 쓴다.
function courseLegendFrom(blocks: UiScheduleBlock[]): { id: string; name: string }[] {
  const byId = new Map<string, string>();
  for (const block of blocks) {
    if (block.courseId && block.courseName && !byId.has(block.courseId)) {
      byId.set(block.courseId, block.courseName);
    }
  }
  return Array.from(byId, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

export function WeekGrid({
  weekDays,
  blocks,
  courseColorIndexById = new Map(),
  courseDeadlines = [],
  onSelectBlock,
}: {
  weekDays: WeekDayInfo[];
  blocks: UiScheduleBlock[];
  // 학기 탭 과목 카드와 같은 색 순서를 쓰기 위해 상위(캘린더 페이지)에서 내려준다 — courseColors.ts.
  courseColorIndexById?: Map<string, number>;
  // 그 주에 마감인 과제들의 (날짜, 과목id) — 날짜 칸 아래에 그 과목 색 동그라미로 표시한다.
  courseDeadlines?: { dateIso: string; courseId: string }[];
  onSelectBlock: (block: UiScheduleBlock) => void;
}) {
  const courseLegend = courseLegendFrom(blocks);
  const deadlinesByDate = deadlineCourseIdsByDate(courseDeadlines);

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
          {TIME_SLOTS.map((hour) => (
            <div key={hour} className="flex items-center gap-1">
              <div className="w-8 shrink-0 text-xs text-slate-300 dark:text-slate-600">{hour}</div>
              {weekDays.map((day) => (
                <div key={day.dateIso} className="min-w-0 flex-1">
                  <GridCell
                    block={findBlock(blocks, day.dateIso, hour)}
                    courseColorIndexById={courseColorIndexById}
                    onSelect={onSelectBlock}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>

        {courseLegend.length > 0 && (
          <div className="mt-3 mb-16 flex flex-wrap gap-x-3 gap-y-1 border-t border-dashed border-slate-100 dark:border-slate-800 pt-2">
            {courseLegend.map((course) => {
              const dotClass = COURSE_COLOR_PALETTE[
                resolveCourseColorIndex(course.id, courseColorIndexById)
              ].border.replace("border-", "bg-");
              return (
                <span
                  key={course.id}
                  className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400"
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                  {course.name}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
