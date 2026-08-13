export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // TODO: 하단 탭바(친구 · 홈 · 학기 · AI, ui_designs 공통 네비게이션) 컴포넌트 연결
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 overflow-y-auto">{children}</div>
      <nav className="border-t border-zinc-200 p-4 text-center text-xs text-zinc-400 dark:border-zinc-800">
        BottomNav placeholder — 친구 · 홈 · 학기 · AI
      </nav>
    </div>
  );
}
