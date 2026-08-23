import { AppMark } from "@/components/ui/AppMark";

// ui_designs/33_splash.png
export function IntroSlide1() {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center px-8 text-center"
      style={{
        background:
          "radial-gradient(ellipse 70% 55% at 50% 32%, #dbeefe 0%, #ffffff 65%)",
      }}
    >
      <AppMark />
      <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        Snoti
      </h1>
      <p className="mt-3 text-base leading-7 text-slate-500 dark:text-slate-400">
        대학생을 위한
        <br />
        AI 학습 플래너
      </p>
    </div>
  );
}
