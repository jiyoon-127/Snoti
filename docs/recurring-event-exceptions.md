# 반복 일정의 날짜별 삭제

## 기존 구조와 구현

- `routines`/`routine_meetings`는 정기 일정의 이름과 주간 반복 규칙이다.
- 수업은 `courses`/`course_meetings`에 저장된다.
- 두 종류 모두 학기 기간의 각 발생 건을 `schedule_blocks`에 미리 저장한다. 발생 건마다 별도 UUID가 있고 원본은 `routine_id` 또는 `course_id`로 식별한다.
- 일·주 캘린더, 홈, 충돌 검사, 자동 배치 API, 빠른 일정 배치, 시험 계획, 재배치는 모두 `schedule_blocks`를 읽는다. 반복 규칙을 별도로 확장해서 가용 시간을 계산하지 않는다.
- 기존 월 캘린더는 시험·과제 마감 점만 표시한다. 반복 일정 자체를 표시하는 월간 시간표는 없으므로 이 화면의 마감 표시 방식은 변경하지 않았다.

`recurring_event_exceptions`는 원본 ID와 KST 발생 날짜(`date`)를 저장한다. 과목/정기 일정 ID 중 정확히 하나만 지정하며, 각각의 ID와 날짜 조합에 UNIQUE 제약이 있다. 같은 원본에 같은 날짜의 시간대가 여러 개 있으면 **그 날짜의 모든 발생 건**에 예외가 적용된다. 확인 문구에도 날짜와 동일 반복 일정에 적용됨을 표시한다.

예외 INSERT 트리거는 해당 날짜의 생성된 블록만 제거한다. 예외 기록과 블록 제거는 한 트랜잭션이며, 규칙·과목·과제는 수정하지 않는다. 이후 블록 INSERT 트리거가 예외 날짜의 재생성을 건너뛰므로 시간표 편집 후에도 삭제 상태가 유지된다. 두 경로가 같은 원본 행을 잠가 재생성과 삭제의 경합을 제어한다. 기존 블록을 예외 날짜로 이동시키려 하면 오류를 반환한다.

따라서 모든 조회와 AI 고정 시간 계산에 별도 필터를 추가할 필요 없이 동일한 유효 일정이 전달된다. 삭제된 날짜는 AI가 사용할 수 있고 다른 날짜의 같은 시간대는 계속 고정 시간이다.

## UI와 소유권

일정 상세의 자체 정기 일정/수업에는 `11/16 월 일정만 삭제`처럼 날짜를 포함한 기본 버튼과 `다른 날짜의 반복 일정은 그대로 유지돼요` 안내를 표시한다. `반복 일정 전체 삭제…`는 별도 보조 버튼이다. 각 버튼에서 선택한 날짜·제목·범위를 다시 확인한 뒤 확정한다.

날짜별 삭제 후에는 실제 일정 블록을 제거하되, 삭제 당시 스냅샷을 캘린더의 흐린 카드로 표시하고 `되돌리기` 버튼을 제공한다. 이 카드는 스케줄러나 충돌 검사 입력에 포함되지 않는다. 일 보기에서는 시간순으로, 주 보기에서는 기존 시간 칸의 흐린 표시와 복원 카드로, 월 보기에서는 해당 월의 복원 카드로 확인한다. 기존 월 캘린더의 시험·과제 마감 점은 그대로다.

`calendar/layout.tsx`의 `CalendarUndoProvider`가 메모리에만 삭제 표시를 보관한다. 일·주·월 전환과 캘린더 내 상세 화면 이동 중에는 유지하며, 캘린더 밖으로 이동하거나 새로고침하면 표시와 되돌리기 버튼은 사라진다. DB의 삭제 예외는 계속 유지되고 자동 복원되지 않는다. 삭제·복원 실패 시 오류와 재시도 기회를 제공하고, 복원 중 중복 요청은 차단한다.

정기 일정 전체 삭제의 `deleteRoutine`은 `delete_routine_recurring_schedule` RPC에서 블록과 원본을 원자적으로 제거한다. 수업 전체 삭제는 소유권을 확인하는 `delete_course_recurring_schedule` RPC에서 수업 반복 규칙과 수업 블록, 해당 수업의 예외만 원자적으로 삭제한다. 과목, 과제와 공부 블록은 유지한다.

예외의 SELECT/INSERT RLS는 원본 소유자를 확인한다. 앱에서 예외 ID/날짜를 바꾸거나 삭제할 일반 정책은 제공하지 않는다. 원본 삭제 시 FK CASCADE로 예외도 정리된다. 삭제 트리거와 취소 RPC는 `SECURITY INVOKER`다. 복원 및 전체 수업 삭제 RPC는 예외를 제거하기 위해 `SECURITY DEFINER`를 사용하며, 호출자와 원본 소유권을 직접 확인한다. 모든 함수는 빈 `search_path`와 명시적 스키마를 사용한다.

`0048`은 예외에 `deleted_blocks` 스냅샷을 추가한다. 서버 트리거가 실제 삭제한 본인 소유 행에서만 스냅샷을 만들므로 클라이언트가 복원 내용을 위조할 수 없다. `cancel_recurring_occurrence`는 로그인·원본 ID·날짜를 검사하고, 트리거에서도 원본 소유권을 직접 확인한 뒤 기존 SELECT/INSERT RLS와 함께 적용한다. 삭제와 스냅샷 반환은 한 번에 처리하며, 중복 요청에는 기존 예외 ID와 최초 스냅샷을 돌려준다.

`restore_recurring_occurrence`는 원본 및 예외를 잠근 뒤 최신 스냅샷을 다시 조회한다. 같은 사용자의 다른 블록과 시간이 겹치면 SQLSTATE `23P01`, detail `recurring_occurrence_restore_conflict`, 한국어 안내 메시지를 반환한다. 이 경우 삭제 예외·기존 일정·스냅샷은 모두 유지되며 UI의 흐린 카드도 남아 재시도할 수 있다.

`0049`부터는 이 경우 앱이 확인 창을 띄운다(`CalendarUndoProvider`). 겹친 공부는 약속 추가 때와 같은 계산(`planStudyBlockMoves`)으로 옮길 자리를 미리 보여주고, 약속·수업·고정한 공부·옮길 자리가 없는 공부는 "겹친 채로 남아요"로 보여준다. 사용자가 확인하면 `restore_recurring_occurrence(id, p_allow_overlap => true)`로 겹쳐도 되돌린 뒤 공부를 옮긴다. 인자를 생략하면(false) 위와 똑같이 멈춘다. 선택은 `pilot_events`에 `restore_conflict`로 남는다. 시간 구간은 `[시작, 종료)`여서 끝과 시작이 맞닿는 일정은 허용한다. 자정 경계도 절대 시각으로 비교한다.

충돌 검사와 복원 사이에 다른 쓰기가 들어오지 않도록 기존 `replace_exam_plan`과 동일하게 `courses` → `schedule_blocks` 순서의 `SHARE ROW EXCLUSIVE` 잠금을 먼저 얻는다. 취소 트리거·복원·전체 삭제가 동일한 순서로 잠근다. 이 잠금은 일반 SELECT는 허용하지만 INSERT/UPDATE/DELETE와 충돌한다([PostgreSQL 잠금 문서](https://www.postgresql.org/docs/current/explicit-locking.html)). 사용자별 잠금이 아니라 두 테이블의 동시 쓰기를 짧게 직렬화하므로 서비스 규모가 커지면 모든 쓰기 경로를 포함한 잠금 설계를 다시 검토해야 한다. 복원 이후 시작하는 일반 일정 편집 자체에 새로운 전역 충돌 금지 제약을 추가한 것은 아니다.

검증을 통과한 뒤에만 예외 제거와 원래 ID/시각/상태의 블록 복원을 수행하며 INSERT/제약 오류도 전체 트랜잭션을 롤백한다. 전체 수업 삭제는 남은 예외도 정리해 오래된 탭의 되돌리기가 전체 삭제한 일정을 되살리지 못하게 한다. 전체 정기 일정 삭제도 같은 잠금 순서의 RPC를 사용한다. `originally_ai_placed`는 기존 삽입 트리거가 초기화하므로 복원 트랜잭션에서 스냅샷 값으로 다시 맞춰 이력도 보존한다.

`calendar_import_id`가 있는 외부 일정은 예외 기능 대상에서 제외한다. 기존 단건 삭제 및 외부 동기화 정책을 유지하며, 외부에서 반복된다는 이유만으로 자체 반복 일정으로 판단하지 않는다.

## 마이그레이션

추가 파일: `supabase/migrations/0047_recurring_event_exceptions.sql`, `0048_recurring_exception_undo.sql`.

기존 기능 커밋의 `0047` 번호를 유지한다. 시험 기간 입력 기능의 `0045`/`0046`은 이 기능의 의존성이 아니다. 최신 main(`4a4a6e6`)의 `0001`~`0044`와 이 마이그레이션을 함께 검증했다. 기존 행을 일괄 삭제하거나 반복 규칙을 바꾸는 초기화 작업은 없다.

서비스 DB에는 적용하지 않았다. 검토 후 **개발/스테이징 DB에서 먼저** 기존 마이그레이션을 적용한 다음 이 SQL 파일 전체를 한 트랜잭션으로 실행한다. 예를 들어 대상이 로컬/스테이징임을 확인한 연결 문자열로:

```powershell
psql "$env:STAGING_DATABASE_URL" --single-transaction --set=ON_ERROR_STOP=1 --file=supabase/migrations/0047_recurring_event_exceptions.sql
psql "$env:STAGING_DATABASE_URL" --single-transaction --set=ON_ERROR_STOP=1 --file=supabase/migrations/0048_recurring_exception_undo.sql
```

Supabase의 기존 마이그레이션 배포 절차를 사용한다면 두 파일을 순서대로 포함한다. 이미 `0047`을 적용했다면 `0048`만 추가한다. 테이블/함수가 준비된 뒤 앱을 배포한다. `0048` 미적용 상태에서 새 삭제 기능을 사용하면 RPC 호출 자체가 실패하므로 기존 일정은 보존된다. 이전에 생성된 예외는 계속 적용되며 과거에 삭제한 블록 스냅샷을 임의로 만들어 채우지 않는다.

이번 검토에서는 사용자가 `0048`을 아직 적용하지 않았다고 확인하여 후속 마이그레이션을 만들지 않고 파일을 직접 보완했다. 서비스 접속 정보에는 공개 anon 키만 있어 관리용 마이그레이션 이력을 직접 조회하지 않았고, 실제 Supabase에는 어떤 SQL도 실행하지 않았다. 적용할 때는 대상 DB의 `0047` 적용 및 `schedule_blocks` 스키마를 먼저 확인하고, 파일 전체를 한 트랜잭션으로 실행한다(SQL Editor라면 `BEGIN;`/`COMMIT;`으로 감싼다). 부분 실행이나 이미 적용한 `0048`의 재실행은 피한다.

현재 저장소 스키마의 모든 `schedule_blocks` 컬럼을 JSON으로 저장/복원해 동일성을 검증했다. 향후 컬럼 추가·자료형 변경·generated/identity 컬럼 도입 시에는 기존 스냅샷의 호환성을 다시 검토해야 한다. 비어 있거나 소유권·날짜·원본이 맞지 않는 스냅샷은 예외를 제거하지 않고 오류를 반환한다.

## 자동 검증

앱 의존성/lockfile에는 테스트 라이브러리를 추가하지 않았다. 테스트 전용 PGlite 0.5.16을 임시 폴더에 설치해서 실행할 수 있다:

```powershell
$recurringTestTools = Join-Path $env:TEMP 'snoti-recurring-test-tools'
npm install --prefix "$recurringTestTools" --no-save --package-lock=false --ignore-scripts @electric-sql/pglite@0.5.16
$env:PGLITE_MODULE_PATH = Join-Path $recurringTestTools 'node_modules/@electric-sql/pglite'
node scripts/test-recurring-event-exceptions.cjs
Remove-Item Env:PGLITE_MODULE_PATH
```

테스트는 메모리 PostgreSQL에 저장소의 모든 SQL 마이그레이션을 적용하고 실제 authenticated/anon 역할로 RLS와 트리거를 실행한다. 앱의 생성·삭제·조회 함수 및 실제 AI 배치 함수를 사용하며, Supabase 전송 부분만 SQL 어댑터로 대체한다. 사용자 키나 서비스 DB 연결은 필요 없다.

검증 시나리오: 특정 날짜 삭제, 전후 주 유지, 서로 다른 날짜 삭제, 중복 요청, 세션 전환과 일/주/월 범위 재조회, KST 00:00·23:59 경계, 타 사용자/익명 권한 차단, 정기 일정 및 수업 재생성, 실패 시 롤백, AI 가용 시간, 예외 날짜 이동 차단, 외부 일정 보존, 전체 반복 삭제와 일반 일정 삭제.

2026-11-12 최신 main 통합 검증 결과:

- PGlite에 저장소 SQL 46개(`0001`~`0044`, `0047`~`0048`)를 실제 적용한 통합 시나리오 24개 통과. `pg_get_triggerdef`로 BEFORE INSERT 연결을 확인했다. 날짜별 삭제/복원, 재요청, 여러 발생 건, 소유권/RLS, 스냅샷 위조 방지, 시간 충돌·자정·인접 구간, 모든 행 필드의 JSON 왕복, 트리거 실행 뒤 제약 오류 및 복원 오류의 롤백, 전체 삭제 후 오래된 되돌리기 차단을 검증했다. 최신 가용 시간/재배치 계산과 공부의 고정·시험 종류·완료 기록 보존도 확인했다.
- 실제 로컬 PostgreSQL 18.6의 별도 연결 4개를 사용하는 동시 요청 시나리오 9개 통과. `pg_blocking_pids`로 두 번째 연결이 실제로 대기 중인지 확인한 뒤 첫 번째 트랜잭션을 커밋하는 방식으로 검증했다. 중복 취소·복원, 취소 대기 후 복원, 전체 수업/정기 일정 삭제와 복원의 양방향 순서, 일반 INSERT가 먼저인 충돌 거절, 복원 후 오래된 AI 미리보기 저장 거절 및 직접 INSERT 권한 검사를 포함한다.
- `node scripts/test-recurring-undo-ui.cjs`: 실제 일정 상세·캘린더 페이지 및 공통 layout/provider를 로컬 headless Chrome에서 실행했다. 390px 모바일 뷰포트에서 날짜별/전체 삭제 버튼 구분, 흐린 표시, 일·주·월 전환 중 유지, 되돌리기, 실패 후 재시도, 중복 클릭 방지와 캘린더 이탈 시 임시 표시만 사라지는 동작을 검증한다. 브라우저 위치가 다르면 `CHROME_PATH`로 지정한다. 라우팅과 Supabase 전송만 테스트 경계로 대체하며 실제 서비스에 요청하지 않는다.
- 기존 회귀 테스트 58개 통과: `node --test scripts/test-appointment-rebalance.cjs scripts/test-exam-planning.cjs scripts/test-focus-start.cjs scripts/test-pilot-metrics.cjs scripts/test-report-stats.cjs`.
- `next typegen`, `tsc --noEmit`, `npm run lint`, 기본 Turbopack의 `npm run build` 모두 통과. 새 worktree에 `npm ci --ignore-scripts --no-audit --no-fund`로 lockfile의 의존성을 설치했으며 package.json/lockfile은 변경하지 않았다.
- 빌드는 서비스 환경 변수를 주입하지 않은 상태에서 성공했으며 기존 Gemini API 키 안내가 출력됐다. 실제 Gemini·Supabase 통신 성공을 의미하지 않는다.

동시 요청 테스트를 Windows에서 재현하려면 테스트 전용 도구를 설치하고 다음 명령을 실행한다. 앱 의존성/lockfile은 바뀌지 않으며 테스트는 자체 생성한 임시 클러스터만 사용한다. `.env`나 서비스 DB URL은 읽지 않는다. 서버는 127.0.0.1에만 바인딩하며 종료 후 임시 데이터와 서버를 정리한다.

```powershell
npm install --prefix node_modules/.cache/recurring-postgres-tools --no-save --package-lock=false --ignore-scripts @embedded-postgres/windows-x64@18.6.0-beta.19 pg@8.23.1
node scripts/test-recurring-concurrency.cjs
```

## 최신 main으로 기능 분리

`git fetch origin` 후 기존 로컬 main `f101cbe`가 원격 main `4a4a6e6`의 조상임을 확인했다. 로컬 전용 커밋은 0개, 뒤처진 커밋은 68개였으며 main을 체크아웃한 worktree도 없었다. 이 조건을 확인한 뒤 main 참조만 fast-forward했다.

`feature/recurring-exceptions-clean`은 `4a4a6e6`에서 분기했고 작업 폴더는 `C:/Users/choim/Snoti-recurring-clean`이다. 기존 `b9ce25f`를 cherry-pick한 결과 커밋은 `6336985`다. `튜토리얼`, `minor-fix`, 기존 정기 일정 브랜치와 worktree는 보존한다. 다른 기능 브랜치의 독립 커밋이나 기본 프로젝트의 미커밋 파일은 가져오지 않았다.

충돌은 일정 상세 `page.tsx`와 `src/lib/supabase/types.ts` 두 곳이었다. 최신 main의 일정 고정·완료 상태와 `replace_exam_plan` RPC를 유지하면서 예외 처리 상태 및 `delete_course_recurring_schedule` RPC를 함께 추가했다. 후속 호환성 수정은 이 문서와 `scripts/test-recurring-event-exceptions.cjs`에만 있다. 테스트 로더에 상대 TypeScript import를 지원하고 최신 가용 시간/재배치 및 메타데이터 보존 검증을 추가했다.

원격 push, PR 생성, main 병합, 서비스 DB 마이그레이션은 수행하지 않았다. 검토 후 GitHub PR을 만들려면 이 worktree에서 `git push -u origin feature/recurring-exceptions-clean`을 실행하고 base `main`, compare `feature/recurring-exceptions-clean`으로 PR을 생성한다. 병합 전 스테이징에 `0047`을 적용해 실제 Supabase와 UI를 확인하고, main 변경이 추가됐다면 다시 동기화·검증한다.

## 남은 확인과 개선점

- 실제 Supabase/PostgREST 연결, 재로그인, 모바일 실기기 UI는 직접 검증하지 않았다. DB 재조회와 사용자 세션 전환, 브라우저의 화면 상태와 캘린더 layout 이탈은 자동 검증한다.
- 단일 연결 PGlite에 더해 실제 PostgreSQL의 여러 연결로 경합을 검증했다. 실제 Supabase의 버전·권한·배포된 스키마 및 부하에서는 스테이징 확인이 필요하다.
- 기존 월 캘린더의 시험·과제 점은 반복 일정과 별도 데이터다. 날짜별 반복 일정이 보이는 월간 시간표가 필요하면 별도 UI 작업이 필요하다.
- 캘린더를 떠난 뒤 과거 삭제 내역을 조회해 복원하는 화면은 제공하지 않는다. 취소한 날짜의 스냅샷은 예외 기록에 보관되지만 이번 방문에서 취소한 일정만 UI에 표시한다.
