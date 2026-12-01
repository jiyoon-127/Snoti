import type { Metadata } from "next";
import Link from "next/link";
import { AppMark } from "@/components/ui/AppMark";
import { CONSENT_SECTIONS, CONSENT_VERSION } from "@/lib/consent";

export const metadata: Metadata = { title: "개인정보처리방침 · Snoti" };

// `/privacy` — 로그인 없이 누구나 볼 수 있는 개인정보처리방침(proxy.ts PUBLIC_PATHS).
// Google 캘린더 연결(구글 앱 게시)에 공개된 개인정보처리방침 주소가 필요해서 만들었다.
// 내용은 가입할 때 동의하는 문구(lib/consent.ts)를 그대로 보여준다 — 동의서를 고치면 여기도 같이 바뀐다.
export default function PrivacyPage() {
  return (
    <div className="flex flex-1 flex-col px-4 py-8">
      <div className="flex flex-col items-center">
        <AppMark />
        <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">개인정보처리방침</h1>
        <p className="mt-1 text-center text-sm text-slate-500 dark:text-slate-400">
          Snoti는 KAIST 수업 프로젝트로 운영하는 학습 일정 앱이에요
        </p>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        {CONSENT_SECTIONS.map((section) => (
          <section
            key={section.title}
            className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">{section.title}</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-300">{section.body}</p>
          </section>
        ))}
        <section className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">문의·삭제 요청</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
            앱의 설정 → 피드백으로 알려주시면 확인 후 처리해 드려요.
          </p>
        </section>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">버전 {CONSENT_VERSION}</p>
      <Link href="/" className="mt-2 text-center text-sm font-semibold text-sky-600 dark:text-sky-400">
        Snoti로 돌아가기
      </Link>
    </div>
  );
}
