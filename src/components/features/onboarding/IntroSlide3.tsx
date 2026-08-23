import { CalendarStarIcon } from "@/components/ui/icons";

// ui_designs/35_ending.png
export function IntroSlide3() {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center px-8 text-center"
      style={{
        background: "linear-gradient(to bottom, #7dd3fc 0%, #38a5e0 100%)",
      }}
    >
      <span className="flex h-28 w-28 items-center justify-center rounded-[28px] bg-white dark:bg-slate-900/20">
        <CalendarStarIcon className="h-12 w-12 text-white" />
      </span>

      <h1 className="mt-6 text-4xl font-bold tracking-tight text-white">
        Snoti
      </h1>

      <p className="mt-3 text-lg font-semibold leading-8 text-white">
        흩어진 학기,
        <br />
        Snoti가 정리해드릴게요.
      </p>

      <span className="mt-6 rounded-full bg-white dark:bg-slate-900/20 px-5 py-2.5 text-sm font-medium text-white">
        대학생을 위한 AI 학습 플래너
      </span>
    </div>
  );
}
