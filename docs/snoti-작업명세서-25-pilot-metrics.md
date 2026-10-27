# 작업 명세서 #25 — 파일럿 지표 백오피스 + 배치 이유 A/B 실험

> README의 핵심 질문은 "AI가 배치한 일정을 사용자가 신뢰하고, 실제로 실행하는가"인데, 지금까지 이걸 숫자로 확인할 방법이 없었어요. 파일럿(30~50명, 최소 2주)을 시작하기 **전에** 측정 장치를 먼저 깔아둬야, 파일럿 첫날 가입한 사람부터 데이터가 쌓여요.

## 0. 확인된 현황 (구현 전)

- `/admin`에는 피드백 백오피스(`/admin/feedback`)만 있었고, 지표를 보여주는 화면은 없었음
- implementation.md 10절에 `profiles.experiment_group`으로 A/B를 나눈다고 적혀 있었지만, 실제 코드·DB에는 없었음
- `streak_activity`는 "공부를 완료한 날"만 남겨서, 앱을 열기만 한 날은 기록되지 않음 → 재방문율을 계산할 수 없음
- 빠른 입력은 `quick_tasks.category`(course/club/appointment/other)로 이미 다 저장되고 있어서, 캘린더 통합 사용률은 새 데이터 없이 계산 가능

## 1. 범위

**포함:**
1. 실험 그룹 — 새로 가입하는 사람을 가입 순서대로 "이유 보임 / 이유 숨김"에 번갈아 배정
2. 숨김 그룹에는 배치 이유를 가림 — 일정 상세, 재배치, 미완료 재구성, 배치 미리보기 상세, 빠른 입력 결과 5곳
3. 접속 기록 — 메인 화면에 들어올 때 하루 1행 `app_visits` 기록
4. `/admin/metrics` — README 4개 지표를 목표 달성 여부와 함께 표시, "이날 이후 가입자만" 필터

**포함 안 함:**
- 무작위 배정 — 파일럿 규모에서는 한쪽으로 쏠릴 수 있어 번갈아 배정을 택함
- 통계적 유의성 검정 — 30~50명 규모에선 의미가 약함. 숫자와 분모(n)를 같이 보여주는 것으로 대신
- 지표 추이 그래프 — 2주 파일럿에선 현재 값만으로 충분, 필요하면 다음 라운드

## 2. 데이터 모델 변경 — `supabase/migrations/0038_pilot_metrics.sql`

- `profiles.experiment_group` (`reasons_shown` | `reasons_hidden`, 기존 가입자는 전원 `reasons_shown`)
- `assign_experiment_group()` BEFORE INSERT 트리거 — 현재 profiles 수의 홀짝으로 번갈아 배정
- `app_visits (user_id, visit_date)` — unique, 본인 insert/select RLS

## 3. 로직

- `src/lib/pilot/metrics.ts` `computePilotMetrics` (순수 함수)
  - **배치 실행률**: AI 배치 학습 블록 중 끝난 시각이 지난 것 → `completed` 비율 (미래 블록 제외, 지났는데 처리 안 한 블록은 미실행)
  - **2주차 재방문율**: 가입일을 1일차로 8~14일차에 3일 이상 방문 / 2주차가 다 지난 사용자
  - **배치 이유 노출 효과**: 보임 그룹 실행률 − 숨김 그룹 실행률 (%p)
  - **캘린더 통합 사용률**: `quick_tasks` 중 `category != 'course'` 비율
  - 분모가 0이면 `rate: null` → 화면에 "—"로 표시("0%"와 구분)
- `src/app/api/admin/metrics/route.ts` — 피드백 백오피스와 같은 `ADMIN_FEEDBACK_PASSWORD`, 서비스 롤 키로 읽음. PostgREST 1000행 제한 때문에 페이지를 나눠 끝까지 읽음
- `src/hooks/useShowPlacementReasons.ts` — 그룹을 불러오는 동안은 숨김(숨김 그룹에 이유가 잠깐 보이면 실험이 오염됨). 실패하면 보임
- `src/lib/supabase/pilot.ts` `recordAppVisit` — localStorage로 같은 기기 하루 1회만 요청, 중복은 DB unique가 무시

## 4. 수용 기준

- [x] 새 계정 2개를 만들면 하나는 보임, 하나는 숨김 그룹이 된다
- [x] 숨김 그룹 계정에서 5개 화면 모두 배치 이유가 보이지 않는다
- [x] `/admin/metrics`에 비밀번호를 넣으면 4개 지표와 그룹별 인원이 보인다
- [x] 측정할 데이터가 없는 지표는 "—"로 보인다
- [x] `node --test scripts/test-pilot-metrics.cjs` 통과

## 5. 주의

- **0038 적용 전에 배포하면** 접속 기록은 조용히 실패하고(화면 영향 없음), A/B 훅은 "보임"으로 동작해요. 지표 화면은 에러가 나요
- 파일럿 시작일 전에 가입한 팀원·지인은 전원 "보임" 그룹이라, 지표 화면에서 반드시 시작일 필터를 넣고 봐야 해요
