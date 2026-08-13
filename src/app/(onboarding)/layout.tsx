export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // TODO: 하단 탭바 없는 풀스크린 온보딩 레이아웃 (스플래시 → 워크스루)
  return <div className="flex flex-1 flex-col">{children}</div>;
}
