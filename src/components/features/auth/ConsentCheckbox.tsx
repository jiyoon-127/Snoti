"use client";

import { useState } from "react";
import { CONSENT_SECTIONS, CONSENT_SUMMARY } from "@/lib/consent";

// 개인정보 수집·이용 동의 체크박스 + "자세히 보기"로 펼치는 전문. 회원가입(/signup)과 동의
// 화면(/consent)에서 같이 쓴다. defaultOpen이면 처음부터 전문을 펼쳐서 보여준다.
export function ConsentCheckbox({
  checked,
  onChange,
  defaultOpen = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="w-full rounded-xl border border-slate-200 dark:border-slate-700 p-3">
      <div className="flex items-start gap-2">
        <input
          id="privacy-consent"
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-sky-500"
        />
        <label htmlFor="privacy-consent" className="flex-1 text-sm text-slate-700 dark:text-slate-200">
          <span className="font-semibold text-rose-500">(필수)</span> {CONSENT_SUMMARY}
        </label>
        <button
          type="button"
          onClick={() => setIsOpen((current) => !current)}
          className="shrink-0 text-xs font-semibold text-slate-500 underline underline-offset-2 dark:text-slate-400"
        >
          {isOpen ? "접기" : "자세히"}
        </button>
      </div>
      {isOpen && (
        <div className="mt-3 flex max-h-64 flex-col gap-3 overflow-y-auto rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
          {CONSENT_SECTIONS.map((section) => (
            <div key={section.title}>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{section.title}</p>
              <p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-600 dark:text-slate-300">
                {section.body}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
