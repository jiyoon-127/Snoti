"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { sendFeedback } from "@/lib/supabase/feedback";

const THANK_YOU_MESSAGE_MS = 2500;

export function FeedbackField() {
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showThankYou, setShowThankYou] = useState(false);

  async function handleSend() {
    if (!message.trim() || isSending) return;

    setIsSending(true);
    setSendError(null);
    try {
      const supabase = createClient();
      await sendFeedback(supabase, message, "/settings");
      setMessage("");
      setShowThankYou(true);
      setTimeout(() => setShowThankYou(false), THANK_YOU_MESSAGE_MS);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "피드백을 보내지 못했어요.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">피드백 보내기</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        불편했던 점이나 아쉬운 점을 자유롭게 남겨주세요
      </p>

      <textarea
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="예: 강의계획서 업로드가 잘 안 돼요"
        rows={3}
        className="mt-3 w-full resize-none rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
      />

      <button
        type="button"
        onClick={handleSend}
        disabled={isSending || !message.trim()}
        className="mt-3 w-full rounded-xl bg-sky-500 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        {isSending ? "보내는 중..." : "보내기"}
      </button>

      {sendError && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{sendError}</p>}
      {showThankYou && (
        <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
          소중한 의견 감사해요!
        </p>
      )}
    </div>
  );
}
