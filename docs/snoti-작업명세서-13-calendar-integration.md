# 작업 명세서 #13 — 기존 캘린더 통합 기능 (ICS 내보내기)

> 발표 피드백: "기존 캘린더의 통합 기능을 배제하면 안 된다 — 그냥 시간표 관리 앱이 되면 안 된다." Snoti는 수업·과제·개인 약속·동아리를 한 곳에 모아서 빈 시간을 자동으로 채워주는 게 핵심인데, 지금은 그 일정이 Snoti 안에만 갇혀 있어요. 이번 라운드(v0)는 Snoti에서 짠 일정을 표준 캘린더 파일(.ics)로 내보내서, 사용자가 원래 쓰던 Google 캘린더/Apple 캘린더 등과 연결할 수 있게 하는 거예요 — "그냥 시간표 앱이 아니라 통합 일정 관리자"라는 포지셔닝의 실제 증거가 돼요.

## 1. 범위

**포함 (v0 — 이번 라운드):**
1. 로그인한 사용자의 `schedule_blocks` + `quick_tasks`를 표준 iCalendar(.ics) 형식으로 변환해서 내려주는 API
2. 설정 화면에 "캘린더 앱으로 내보내기" 버튼 — 다운로드 방식
3. 내보낸 .ics 파일이 Google 캘린더 등 실제 캘린더 앱에서 정상적으로 읽히는지 확인

**옵트인 원칙 (중요):** 이 기능은 원하는 사용자만 쓰는 기능이에요. 자동으로, 또는 백그라운드에서 누군가의 일정이 내보내지는 일은 절대 없어야 해요 — `/settings`에서 사용자가 버튼을 **직접 눌렀을 때만**, 그 순간의 일정으로 파일이 만들어져요. 아무 조작도 안 하면 아무 일도 일어나지 않는 게 기본 상태예요.

**포함 안 함 (v1 — 다음 라운드, 여유 있으면):**
- 외부 캘린더(Google/학교 캘린더 등)의 공개 ICS 구독 URL을 등록해서 그 일정을 가져오는 기능 — OAuth 없이 구독 URL 방식으로 구현 가능하지만, 이번 라운드 범위 밖. 아래 §4에 다음 라운드를 위한 설계만 간단히 남겨둠
- 실시간 양방향 동기화(Snoti에서 수정하면 Google 캘린더도 자동 갱신 등) — 범위 밖

## 2. 데이터 모델 변경

v0는 없음 — 기존 데이터를 변환만 해서 내려주는 거라 새 테이블 불필요.

(v1을 나중에 하게 되면 아래 테이블이 필요해요. 지금 단계에서는 만들지 않음)
```sql
-- 다음 라운드(v1)용 — 지금은 실행하지 않음
create table public.external_calendar_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ics_url text not null,
  label text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);
```

## 3. ICS 내보내기 — 신규 `src/app/api/calendar/export.ics/route.ts`

- `GET` 요청, 로그인된 사용자 세션 기준으로 본인 일정만 조회 (`createClient` from `@/lib/supabase/server`, 기존 API 라우트들과 동일한 인증 패턴)
- 이 엔드포인트는 사용자가 `/settings`에서 버튼을 눌렀을 때만 호출됨 — 크론/스케줄러 등으로 자동 호출하는 코드는 만들지 않음
- `schedule_blocks`(전체 또는 앞으로 N개월 — 과거 데이터까지 다 내보낼 필요는 없으니 예: 오늘 -7일 ~ +90일 범위 추천) + `quick_tasks`(마감일이 있는 것들, `due_at` 기준으로 종일 이벤트 또는 지정 시간 이벤트로 변환) 조회
- iCalendar 포맷으로 직접 문자열 생성 (외부 라이브러리 없이도 VEVENT 블록만 만들면 충분히 표준 호환됨):
```
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Snoti//Schedule Export//KO
BEGIN:VEVENT
UID:<schedule_block.id>@snoti.app
DTSTART:<starts_at를 UTC로 변환, YYYYMMDDTHHMMSSZ 형식>
DTEND:<ends_at를 UTC로 변환>
SUMMARY:<title>
END:VEVENT
...
END:VCALENDAR
```
- 응답 헤더: `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="snoti.ics"`
- 날짜/시간 변환은 `src/lib/scheduling/format.ts`에 이미 있는 KST 관련 헬퍼들을 참고하되, iCalendar는 UTC(`Z` 접미사) 표기가 표준이라 `new Date(startsAt).toISOString()`을 `YYYYMMDDTHHMMSSZ` 형태로 다시 포맷하는 작은 헬퍼 하나 추가 필요 (`src/lib/scheduling/ics.ts` 신규 제안)

## 4. 화면/로직

### 설정 화면에 버튼 추가
- `src/app/(main)/settings/page.tsx`에 "캘린더 앱으로 내보내기" 항목 추가 — 클릭 시 `/api/calendar/export.ics`로 이동(다운로드 트리거). `<a href="/api/calendar/export.ics" download>` 형태면 별도 JS 없이 브라우저가 알아서 다운로드 처리
- 간단한 설명 문구도 같이: "지금까지의 일정을 파일로 내려받아 Google 캘린더 등에서 가져오기 하실 수 있어요" (구독형 URL이 아니라 파일 다운로드 방식이고, 누를 때만 동작한다는 걸 명확히)
- 기본 화면 진입 시 자동으로 다운로드가 시작되거나 API가 호출되면 안 됨 — 버튼을 누르는 그 클릭 자체가 유일한 트리거

### (참고, v1 설계만) 외부 캘린더 가져오기
- v1을 하게 되면: `src/lib/scheduling/syncExternalCalendar.ts`(신규)가 등록된 `ics_url`을 주기적으로 fetch해서 파싱, 그 시간대를 `placeStudyBlocks`의 `fixedBlocks`(겹치면 안 되는 시간)로 취급
- OAuth 없이 "공개 구독 URL 붙여넣기" 방식이라 학기 프로젝트 범위에 적합 — 지금 명세에는 방향만 남겨두고, v0가 끝난 뒤 별도 명세서(#14)로 분리해서 진행하는 걸 추천
- v1도 같은 옵트인 원칙을 지켜야 함: 사용자가 설정에서 명시적으로 "연동 켜기"를 하기 전까지는 `external_calendar_sources`에 아무 것도 등록되지 않고, 동기화도 돌지 않아야 함. 언제든 "연동 끄기"로 등록을 지울 수 있어야 함

## 5. 수용 기준

- [ ] `/api/calendar/export.ics` 호출 시 로그인한 사용자의 일정이 담긴 .ics 파일이 내려온다
- [ ] 다운로드한 .ics 파일을 Google 캘린더(웹, "가져오기" 메뉴)에 실제로 업로드해보면 일정들이 정상적으로 들어온다
- [ ] `/settings`에서 버튼 클릭 한 번으로 다운로드된다
- [ ] 버튼을 누르지 않은 사용자는 아무 파일도 만들어지지 않고, 어떤 자동/백그라운드 내보내기도 실행되지 않는다 (옵트인 확인)
- [ ] 본인 데이터만 내려온다 (다른 사용자 일정이 섞이지 않음 — 인증 세션 기준 필터링 확인)
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/supabase/server.ts` — API 라우트에서 쓰는 서버용 Supabase 클라이언트 생성 패턴 (`src/app/api/schedule/generate/route.ts`, `src/app/api/syllabus/analyze/route.ts` 등에서 이미 쓰고 있는 방식 그대로)
- `src/lib/supabase/scheduleBlocks.ts`의 `loadScheduleBlocks` — 범위 조회 쿼리 참고 (단, 이번엔 넓은 범위라 `from`/`to`를 오늘 -7일~+90일 정도로 넉넉하게)
- `src/lib/scheduling/format.ts` — 날짜/시간 변환 헬퍼들 (KST 처리 방식 참고, ICS는 UTC라 별도 변환 필요)
- `src/app/(main)/settings/page.tsx` — 버튼 추가할 위치 (이미 계정 관리 등 여러 항목이 리스트로 있는 화면이라 그 패턴 그대로 항목 하나 추가하면 됨)

## 7. 진행 방식

.ics 포맷 자체는 텍스트 조합이라 라이브러리 없이도 충분히 만들 수 있어요 (줄바꿈은 `\r\n`이어야 하는 것만 주의). 완성되면 실제로 브라우저에서 다운로드받아 Google 캘린더에 "가져오기"로 넣어보는 수동 테스트가 꼭 필요해요 — 형식이 살짝만 어긋나도 캘린더 앱이 통째로 무시하는 경우가 많아요.
