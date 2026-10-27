export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 스플래시(/) → 워크스루 → 회원가입/로그인 화면용 풀스크린 레이아웃. 하단 탭바·FAB은 (main)/layout.tsx에만
  // 있어서 여기엔 따로 숨길 것이 없다 — 화면이 세로로 꽉 차게 감싸기만 한다.
  return <div className="flex flex-1 flex-col">{children}</div>;
}
