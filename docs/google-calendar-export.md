# Google 캘린더로 바로 보내기 (2026-12-02)

Snoti 일정(다른 캘린더에서 가져온 일정 제외 — 구독 주소와 같은 목록)을 사용자의 Google 캘린더에 **5분 안에 자동으로** 넣는다.
구독 주소는 Google이 몇 시간~하루마다 가져가서 늦게 보였던 문제를 푼다. 구독 주소는 Google 연결 없이 쓸 수 있어서 그대로 둔다.

- Google 권한은 `calendar.app.created` 하나. Snoti가 Google에 'Snoti' 캘린더를 만들고 **그 캘린더만** 다룬다. 다른 Google 일정은 읽지 않는다.
- 사용자가 Google에서 'Snoti' 캘린더의 일정을 직접 고치거나 지우면 Snoti는 그 일정을 더 이상 건드리지 않는다(If-Match/etag로 감지).
  설정의 "다시 스노티 일정에 맞추기"를 누르면 Snoti 내용으로 덮어쓴다.
- 연결 해제하면 Google의 'Snoti' 캘린더를 지우고 권한을 돌려준다.
- 팀원 브랜치 `feature/google-calendar-sync`(PR #5)의 토큰 암호화 방식을 따랐다. 그 브랜치의 **가져오기(Google 일정 읽기)** 기능은 넣지 않았다 — 읽기 권한 심사·개인정보 문제로 베타 이후 팀에서 결정.

## 코드
- `supabase/migrations/0053_google_calendar_exports.sql` — 연결 정보(암호화한 토큰, 보낸 일정 기록). 서버만 읽고 쓴다.
- `src/lib/googleCalendar/google.ts` — 구글 연결·토큰·API
- `src/lib/googleCalendar/exportSync.ts` — 비교해서 바뀐 것만 추가·수정·삭제
- `src/app/api/calendar/google/{connect,callback}` — 연결, `src/app/api/calendar/google` — 상태·지금 반영·다시 맞추기·해제
- `src/app/api/reminders/focus-start` ⑥ — 5분마다 반영(한 번에 25초까지, 남으면 다음 차례)
- `src/components/features/settings/GoogleCalendarSyncField.tsx` — 설정 화면(환경변수가 없으면 안 보임)
- 테스트: `node --test scripts/test-google-calendar-export.cjs` (가짜 Google로 11가지 상황)

## 켜는 순서 (사람이 직접)

### 1. Supabase — SQL 실행
SQL Editor에서 `supabase/migrations/0053_google_calendar_exports.sql` 내용을 실행한다.

### 2. Google Cloud Console
1. console.cloud.google.com → 프로젝트 선택(지금 Google 로그인에 쓰는 프로젝트를 써도 된다).
2. **APIs & Services → Library → "Google Calendar API" → Enable.**
3. **Google Auth Platform**(또는 OAuth consent screen)
   - Branding: 앱 이름 `Snoti`, 지원 이메일, 홈페이지 `https://snoti.vercel.app`, 개인정보처리방침 주소.
   - Audience: External.
   - **Data Access → Add or remove scopes → `.../auth/calendar.app.created` 추가.**
     → 이 화면에서 이 권한이 **민감(Sensitive)** 으로 표시되는지 확인할 것. 아래 4번이 달라진다.
4. **Clients → Create client → Web application**
   - Authorized redirect URIs: `https://snoti.vercel.app/api/calendar/google/callback`
     (로컬 시험용으로 `http://localhost:3000/api/calendar/google/callback`도 추가 가능)
   - 만들어진 **Client ID**와 **Client secret**을 복사.

### 3. Vercel 환경변수 (Production) → Redeploy
| Key | Value |
|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | 2-4의 Client ID |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | 2-4의 Client secret |
| `GOOGLE_CALENDAR_TOKEN_KEY` | 아래 PowerShell 명령으로 만든 값(한 번 정하면 바꾸지 말 것 — 바꾸면 모두 다시 연결해야 함) |

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

### 4. 공개 상태 — 권한 등급에 따라
> 2026-12-02 확인: Snoti 프로젝트의 데이터 액세스에서 `calendar.app.created`는 **민감하지 않은 범위**로 표시됐다 → 심사 없이 게시(In production) 가능.

- **민감이 아니면**: Audience에서 **Publish app(In production)**. 누구나 연결할 수 있고 7일 만료가 없다.
  (앱 이름·로고를 동의 화면에 보이려면 브랜드 확인이 따로 필요할 수 있다.)
- **민감이면**: 심사 전에는 **Testing**으로 두고 Audience → Test users에 참가자 Google 이메일을 등록(최대 100명).
  이 상태에서는 **7일마다 연결이 끊겨** 설정에 "다시 연결하기"가 뜬다. 심사를 받으면 이 문제가 없어진다.

## 켜기 전에
- 참가자 개인정보 안내: Google 계정 연결 정보(암호화)를 저장하고, Snoti 일정을 사용자의 Google 캘린더로 보낸다는 내용 추가.
- 실제 계정으로 확인할 것: 연결 → 5분 안에 일정이 들어오는지, 하루 종일·마감(0분) 일정 모양, Google에서 고친 일정이 유지되는지,
  다시 맞추기, 연결 해제 시 'Snoti' 캘린더가 지워지는지.
