# 작업 명세서 #17 — 인앱 피드백 루프 (배포 후 피드백받기)

> 발표 피드백: "피드백 루프", "배포 후 피드백받기". 곧 파일럿(30~50명, 최소 2주)을 운영할 예정인데, 지금 앱 안에는 사용자가 의견을 남길 방법이 전혀 없어요 — 카카오톡이나 구글폼 링크를 따로 돌리지 않는 한 피드백을 모을 방법이 없어요.

## 0. 확인된 현황 (검증 결과)

`feedback`, `피드백` 관련 코드/테이블이 프로젝트 전체에 없음 (검색 결과 0건 — 주석에 "완료 피드백 화면"이라는 표현이 딱 한 번 나오는데 이건 무관한 문구). 인앱 피드백 수집 기능은 이번이 처음.

## 1. 범위

**포함:**
1. 사용자가 앱 안에서 텍스트로 피드백을 보낼 수 있는 폼 (설정 화면에 추가)
2. `feedback` 테이블에 저장 — 파일럿 기간 동안은 Supabase 대시보드에서 직접 확인
3. 보낸 직후 "감사 인사" 안내

**포함 안 함:**
- 피드백에 대한 답장 기능(인앱 알림 등) — 이번엔 수집만
- 카테고리 분류, 별점, 스크린샷 첨부 등 — v0는 자유 텍스트 한 줄이면 충분
- 관리자 대시보드 화면 — Supabase 대시보드 테이블 뷰로 충분 (사용자 수가 파일럿 규모라 이거면 됨)

## 2. 데이터 모델 변경 — `supabase/migrations/0010_feedback.sql`

```sql
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  message text not null,
  page_path text, -- 어느 화면에서 보냈는지 (선택, 문제 재현에 도움)
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

-- 쓰기는 본인 것만, 조회는 굳이 클라이언트에 열어줄 필요 없음(Supabase 대시보드에서 직접 확인)
create policy "feedback is insertable by its owner"
  on public.feedback for insert
  with check (auth.uid() = user_id);
```

## 3. 로직 — `src/lib/supabase/feedback.ts` (신규)

```ts
export async function sendFeedback(
  supabase: TypedClient,
  message: string,
  pagePath?: string
): Promise<void>
```
- `user_id`는 `auth.getUser()`로 채움
- 빈 문자열/공백만 있는 메시지는 클라이언트에서 막기 (서버 제약은 없어도 됨 — 파일럿 규모라 과한 검증 불필요)

## 4. 화면/로직

### 설정 화면에 섹션 추가 — `src/app/(main)/settings/page.tsx`
- "캘린더 가져오기" 섹션 아래(또는 위)에 "피드백 보내기" 카드 추가
- textarea + "보내기" 버튼, 신규 컴포넌트 `FeedbackField.tsx` (`CalendarImportField.tsx`와 같은 카드 스타일 재사용)
- 전송 성공 시 "소중한 의견 감사해요!" 안내 문구를 잠깐 보여주고 textarea 비움
- `pagePath`는 `usePathname()`으로 "피드백 보내기 버튼을 누른 화면"이 아니라 그냥 `/settings`로 고정해도 되고, 굳이 여러 화면에 다 붙일 필요는 없음(설정 화면 한 곳으로 충분)

## 5. 수용 기준

- [ ] 설정 화면에서 텍스트를 입력하고 "보내기"를 누르면 `feedback` 테이블에 실제로 저장된다
- [ ] 빈 텍스트로는 전송 버튼이 비활성화된다
- [ ] 전송 후 감사 문구가 보이고 입력창이 비워진다
- [ ] 다른 사용자의 피드백을 클라이언트에서 조회할 수 없다 (RLS 확인 — 애초에 select 정책이 없음)
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/components/features/settings/CalendarImportField.tsx` — 카드 안에 입력창 + 버튼 있는 패턴 그대로 재사용
- `src/app/(main)/settings/page.tsx` — 섹션 추가할 위치
- `src/lib/supabase/checkins.ts` — "간단한 값 하나를 저장하는 테이블" 패턴 참고 (다만 여긴 upsert가 아니라 매번 새 행을 insert)

## 7. 진행 방식

마이그레이션(작고 간단) → `feedback.ts` → `FeedbackField.tsx` → settings 페이지에 연결, 순서대로 빠르게 끝낼 수 있는 작업이에요. 파일럿 시작 전에 반영되면 좋아요.
