# 작업 명세서 #6 — 학기 수동 설정 (강의계획서 없이 학기·과목 직접 입력)

> 지금까지 학기를 시작하는 유일한 방법은 강의계획서 PDF를 올려서 AI가 분석하게 하는 것뿐이에요(`/semester/upload` → `/semester/review`). 그런데 강의계획서가 없는 과목도 있고(스터디 모임, 온라인 강의, 청강 등), PDF가 없거나 AI가 잘못 읽었을 때 처음부터 손으로 입력하고 싶을 수도 있어요. 이번 라운드는 그런 경우를 위한 "직접 입력" 경로를 하나 더 만드는 거예요. 다행히 저장하는 쪽(백엔드) 함수들은 이미 다 있어서 — `saveSemester`, `saveCourses`, `generateClassBlocks` — 화면만 새로 만들면 대부분 해결돼요.

## 1. 범위

**포함:**
1. `/semester` 화면에 등록된 과목이 하나도 없을 때, 기존 "강의계획서 업로드" 버튼 옆에 "직접 입력하기" 버튼 추가
2. 새 화면 `/semester/setup` — 학기 시작일/종료일 입력 (필수)
3. 같은 화면에서 과목을 하나씩 추가 — 과목명(필수), 수업 요일/시간(선택, 여러 개 가능), 중간/기말고사 날짜(선택), 과제 목록(선택), 평가 비율(선택, 기본 0)
4. "완료" 누르면 기존 `saveSemester` + `saveCourses` + `generateClassBlocks`/`saveScheduleBlocks`를 그대로 재사용해서 저장
5. `/semester/review`(강의계획서 검수 화면)의 학기 기간 기본값이 지금은 하드코딩(`2026-03-02` ~ `2026-06-19`)돼 있는데, 이미 등록된 학기가 있으면 `loadSemester`로 그 값을 불러와 채우도록 개선

**포함 안 함:**
- 이미 저장된 과목/학기를 나중에 수정하는 화면 (이번엔 "새로 만들기"만, "수정"은 다음 라운드)
- 시험 계획(exam plan) 관련 화면 — 그건 이미 있는 기능이라 손대지 않음

## 2. 데이터 모델 변경

**없음.** `semesters`, `courses`, `assignments`, `course_meetings`, `schedule_blocks` 테이블이 이미 다 있고, 강의계획서 흐름이랑 완전히 같은 모양으로 저장하면 돼요. 새 마이그레이션 필요 없어요.

## 3. 화면 구성 — `/semester/setup`

기존 강의계획서 검수 화면(`src/app/(main)/semester/review/page.tsx`)이랑 거의 같은 구조를 그대로 재사용할 수 있어요. 차이는:

- 시작점이 AI 분석 결과(`SyllabusUploadContext`의 `courses`)가 아니라 빈 배열 `[]`부터 시작한다는 것
- "과목 추가" 버튼으로 새 빈 `Course` 객체(타입은 `src/components/features/syllabus/course.ts`)를 배열에 push
- 각 과목은 review 화면과 동일한 컴포넌트로 편집: `EditableField`(과목명/시험/과제 텍스트), `ClassMeetingsField`(수업 요일·시간), `GradeWeightsField`(평가 비율)
- `weightsNeedsReview`/`meetingsNeedsReview` 필드는 AI 신뢰도 표시용이라, 수동 입력에서는 항상 `false`로 시작
- 학기 시작/종료일 입력은 review 화면과 같은 `<input type="date">` 재사용
- 과목을 하나 이상 채웠으면(0개도 허용, 아래 "진행 방식" 참고) "완료" 버튼으로 저장

## 4. `/semester` 진입점 변경

`courses.length === 0`일 때 보여주는 안내 버튼을 두 개로 나눠주세요.

```
[강의계획서 업로드 →]   [직접 입력하기 →]
```

각각 `/semester/upload`, `/semester/setup`으로 이동합니다.

## 5. review 화면 기본값 개선

`src/app/(main)/semester/review/page.tsx`의 `DEFAULT_SEMESTER_START`/`DEFAULT_SEMESTER_END` 하드코딩 대신, 화면 진입 시 `loadSemester(supabase)`로 이미 저장된 학기가 있으면 그 값으로 `semesterStart`/`semesterEnd`를 초기화해주세요. 없으면 기존 기본값을 그대로 유지하면 돼요.

## 6. 수용 기준

- [ ] `/semester`에 과목이 없을 때 "직접 입력하기" 버튼이 보이고 `/semester/setup`으로 이동한다
- [ ] `/semester/setup`에서 학기 시작/종료일을 입력하지 않으면 저장이 안 된다 (필수 검증)
- [ ] 과목을 여러 개 추가할 수 있고, 과목명만 입력해도 저장된다 (나머지 필드는 전부 선택)
- [ ] 저장하면 `/semester` 화면에 방금 만든 과목이 실제로 보인다
- [ ] 수업 시간을 입력한 과목은 캘린더/홈 화면에 수업 일정으로 나타난다 (`schedule_blocks`에 실제로 생성됨을 확인)
- [ ] 강의계획서로 학기를 이미 등록한 상태에서 `/semester/review`에 다시 들어가면, 하드코딩된 날짜가 아니라 저장된 학기 날짜가 채워져 있다
- [ ] `npm run lint`, `npm run build` 통과

## 7. 참고할 기존 코드

- `src/app/(main)/semester/review/page.tsx` — 거의 그대로 재사용 가능한 화면 구조
- `src/lib/supabase/semesters.ts`의 `saveSemester`/`loadSemester`
- `src/lib/supabase/courses.ts`의 `saveCourses`
- `src/lib/supabase/scheduleBlocks.ts`의 `generateClassBlocks`/`saveScheduleBlocks`
- `src/components/features/syllabus/` 안의 `EditableField`, `ClassMeetingsField`, `GradeWeightsField`, `course.ts`

## 8. 진행 방식

평가 비율(중간/기말/과제) 셋의 합이 100을 넘지 않게 막는 검증이 `GradeWeightsField`에 이미 있는지 확인하고, 없으면 review 화면과 동일하게 맞춰주세요.

과목을 하나도 안 채우고 "완료"를 누르는 경우(학기 날짜만 등록하고 과목은 0개)도 허용할지 결정이 필요해요 — "일단 학기만 등록해두고 나중에 quickadd로 하나씩 추가"하는 사용자도 있을 수 있으니, 과목 0개 저장도 허용하는 걸 추천해요.
