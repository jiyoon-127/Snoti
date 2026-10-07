# 작업 명세서 #19 — 학기 리포트 이미지로 공유하기

> 발표 피드백: "리포트 작성 공유..?" 지금 `/semester/report`(한 학기 리포트) 화면은 앱 안에서만 볼 수 있고, 밖으로 내보내거나 다른 사람에게 공유할 방법이 없어요. 친구/SNS에 자랑하거나 저장해두고 싶을 때 쓸 수 있게 만들어요.

## 0. 확인된 현황 (검증 결과)

`src/app/(main)/semester/report/page.tsx`는 실데이터(총 학습시간, 과목별 시간, 스트릭, 완료율, 개인화 보정 문구)를 이미 다 화면에 그리고 있음(스펙 #14에서 완성). 공유/내보내기 관련 코드나 라이브러리는 프로젝트에 전혀 없음(`html2canvas`, `html-to-image` 등 미설치).

## 1. 범위

**포함:**
1. `/semester/report` 화면을 이미지(PNG)로 캡처하는 기능
2. 모바일 브라우저에서 `navigator.share`(Web Share API)로 바로 공유 — 카카오톡, 인스타그램 스토리 등에 바로 보낼 수 있음
3. Web Share API를 지원 안 하는 환경(데스크톱 등)에서는 이미지 다운로드로 대체

**포함 안 함:**
- 서버에서 이미지를 미리 렌더링해두는 방식(OG 이미지 생성 등) — 클라이언트에서 즉석으로 캡처하는 방식으로 충분
- `/report`(요약) 화면이나 `/report/history` 화면까지 공유 기능 확장 — 이번엔 정보량이 가장 많은 `/semester/report` 하나만. 반응 보고 확장
- 공유 이미지 커스텀 템플릿(배경/워터마크 디자인 별도 작업) — 지금 화면 그대로 캡처

## 2. 데이터 모델 변경

없음.

## 3. 로직

### 패키지 추가
`html-to-image` (DOM 노드를 PNG로 캡처하는 가벼운 클라이언트 라이브러리, `html2canvas`보다 최신 CSS 호환성이 낫다고 알려져 있음).

### `src/lib/shareImage.ts` (신규)
```ts
export async function captureAndShare(
  element: HTMLElement,
  fileName: string,
  shareTitle: string
): Promise<void>
```
- `html-to-image`의 `toPng(element, { pixelRatio: 2 })`로 캡처 (레티나 화질)
- 캡처한 dataURL을 `File` 객체로 변환
- `navigator.canShare?.({ files: [file] })`가 true면 `navigator.share({ files: [file], title: shareTitle })` 호출
- 아니면 `<a download>` 방식으로 즉시 다운로드 트리거 (blob URL 생성 후 클릭 시뮬레이션)
- 캡처 대상 DOM에 하단 네비게이션(`BottomNav`)이나 플로팅 "+" 버튼이 같이 찍히지 않도록, **캡처 대상은 화면 전체가 아니라 리포트 콘텐츠를 감싸는 특정 `<div>`로 한정**(아래 4번 참고)

## 4. 화면/로직

### `src/app/(main)/semester/report/page.tsx`
- 리포트 콘텐츠(총 학습시간 카드 ~ 개인화 보정 문구까지)를 감싸는 `<div>`에 `ref`를 달아서 캡처 대상으로 지정
- 헤더 영역(뒤로가기 없음, 이 화면은 탭 이동이라 상관없음)이나 하단 "학습 패턴 자세히 보기" 버튼 옆에 "공유하기" 아이콘 버튼 추가
- 캡처 중에는 버튼에 "만드는 중..." 같은 로딩 상태 표시 (캡처가 순간적으로 수백 ms 걸릴 수 있음)
- 실패 시(브라우저 미지원 등) 에러 문구 표시

## 5. 수용 기준

- [ ] "공유하기" 버튼을 누르면 리포트 화면이 실제 이미지로 캡처된다
- [ ] Web Share API를 지원하는 모바일 브라우저에서는 공유 시트가 뜨고, 카카오톡 등으로 실제 전송이 된다
- [ ] 지원 안 하는 환경(데스크톱 크롬 등)에서는 이미지 파일이 다운로드된다
- [ ] 캡처된 이미지에 하단 탭 바/플로팅 버튼이 끼어들지 않는다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/app/(main)/semester/report/page.tsx` — 캡처 대상이 될 화면
- `src/app/api/calendar/export.ics/route.ts`의 파일 다운로드 트리거 패턴(`<a download>`) — Web Share 미지원 시 폴백에 참고

## 7. 진행 방식
`html-to-image` 설치 → `shareImage.ts` 작성 → 리포트 화면에 캡처 대상 div와 버튼 추가, 순서대로 진행. 실제 모바일 브라우저(Web Share API는 데스크톱 크롬 개발자도구로는 정확히 테스트가 안 될 수 있어서) 에서 직접 눌러보는 수동 테스트가 꼭 필요해요.
