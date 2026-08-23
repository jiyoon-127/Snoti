export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "snoti-theme";

// layout.tsx의 <head> 인라인 스크립트와 반드시 같은 로직이어야 한다 —
// 여기서 계산이 달라지면 첫 로딩 때와 이후 토글 때 테마가 다르게 보이는 깜빡임이 생긴다.
export function resolveIsDark(choice: ThemeChoice): boolean {
  if (choice === "dark") return true;
  if (choice === "light") return false;
  return typeof window !== "undefined"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false;
}

export function applyTheme(choice: ThemeChoice): void {
  document.documentElement.classList.toggle("dark", resolveIsDark(choice));
}

export function loadStoredTheme(): ThemeChoice {
  if (typeof window === "undefined") return "system";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function storeTheme(choice: ThemeChoice): void {
  window.localStorage.setItem(THEME_STORAGE_KEY, choice);
}

// layout.tsx 안 인라인 <script>에 문자열로 그대로 삽입해서, 하이드레이션 전(페인트 전)에
// 동기적으로 실행되게 한다 — 그래야 "밝은 화면이 잠깐 보였다가 어두워지는" 깜빡임이 없다.
export const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("${THEME_STORAGE_KEY}");
    var isDark =
      stored === "dark" ||
      (stored !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (isDark) document.documentElement.classList.add("dark");
  } catch (e) {}
})();
`;
