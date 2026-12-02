"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProgressRing } from "@/components/ui/ProgressRing";
import {
  AnalysisStepRow,
  type AnalysisStepStatus,
} from "@/components/features/syllabus/AnalysisStepRow";
import { SparkleIcon } from "@/components/ui/icons";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import { toDisplayCourse } from "@/lib/syllabus/formatCourse";
import type { AnalyzedSyllabusCourse } from "@/app/api/syllabus/analyze/route";
import { CONVERSION_REQUIRED_MESSAGE, isConvertible, requiresConversion } from "@/lib/syllabus/convertible";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE_MESSAGE, totalBytes } from "@/lib/syllabus/uploadLimit";

// `/semester/analyzing` — AI 분석 중 (ui_designs/02_analyzing.png)
// 아래 4단계 체크리스트는 실제 API 응답 구조와 무관한 연출용 진행 표시이며,
// 화면 전환은 이 애니메이션과 실제 분석 요청이 "둘 다" 끝난 뒤에만 일어난다.
const ANALYSIS_STEPS = ["과목명 추출", "시험 일정 분석", "과제 일정 분석", "평가 비율 분석"];
const STEP_DURATION_MS = 900;
const NEXT_ROUTE = "/semester/review";
const UPLOAD_ROUTE = "/semester/upload";

// 한글·워드·PPT 파일은 분석 전에 변환 서버로 PDF로 바꾼다(/api/syllabus/convert, 작업명세서 #27) — 표·레이아웃이
// 살아 있어서 글자만 뽑을 때보다 잘 읽힌다. 변환이 꺼져 있거나 실패하면 워드·PPT는 원래 파일 그대로(글자 추출) 분석하고,
// 한글처럼 직접 못 읽는 파일만 PDF로 저장해 올려 달라고 안내한다.
async function convertForAnalysis(file: File): Promise<File> {
  if (!isConvertible(file.name)) return file;
  try {
    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch("/api/syllabus/convert", { method: "POST", body: formData });
    if (response.ok) {
      const pdfName = file.name.replace(/\.[^.]+$/, ".pdf");
      return new File([await response.blob()], pdfName, { type: "application/pdf" });
    }
  } catch {
    // 아래에서 원래 파일로 이어 간다.
  }
  if (requiresConversion(file.name)) throw new Error(CONVERSION_REQUIRED_MESSAGE);
  return file;
}

export default function SyllabusAnalyzingPage() {
  const router = useRouter();
  const { fileGroups, setCourses } = useSyllabusUpload();
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [fetchState, setFetchState] = useState<"pending" | "done" | "error">("pending");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMockMode, setIsMockMode] = useState(false);
  const [isConverting, setIsConverting] = useState(false);

  const isAnimationFinished = currentStepIndex >= ANALYSIS_STEPS.length;
  const percent = isAnimationFinished
    ? 100
    : Math.round(((currentStepIndex + 0.5) / ANALYSIS_STEPS.length) * 100);

  // 마운트 시 1회: 파일이 없으면 업로드로 되돌리고, 있으면 실제 분석 요청을 보낸다
  useEffect(() => {
    if (fileGroups.length === 0) {
      router.replace(UPLOAD_ROUTE);
      return;
    }

    let cancelled = false;

    async function analyze() {
      try {
        const needsConversion = fileGroups.some((group) => group.some((file) => isConvertible(file.name)));
        if (needsConversion) setIsConverting(true);
        const readyGroups = await Promise.all(fileGroups.map((group) => Promise.all(group.map(convertForAnalysis))));
        if (cancelled) return;
        setIsConverting(false);
        // 워드·PPT가 PDF로 바뀌면서 커졌을 수도 있다 — 서버 한도를 넘으면 보내기 전에 알려준다.
        if (totalBytes(readyGroups.flat()) > MAX_UPLOAD_BYTES) throw new Error(UPLOAD_TOO_LARGE_MESSAGE);
        const formData = new FormData();
        for (const group of readyGroups) {
          for (const file of group) {
            formData.append("files", file);
          }
        }
        formData.append("groupSizes", JSON.stringify(fileGroups.map((group) => group.length)));
        const response = await fetch("/api/syllabus/analyze", {
          method: "POST",
          body: formData,
        });
        if (!response.ok) {
          // 413: 서버(Vercel)가 크기 때문에 받기 전에 끊었다 — 본문이 우리 JSON이 아니라서 따로 안내한다.
          if (response.status === 413) throw new Error(UPLOAD_TOO_LARGE_MESSAGE);
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? "분석 요청이 실패했어요.");
        }
        const body: { courses: AnalyzedSyllabusCourse[]; mockMode?: boolean } =
          await response.json();
        if (cancelled) return;
        setCourses(body.courses.map(toDisplayCourse));
        setIsMockMode(Boolean(body.mockMode));
        setFetchState("done");
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(
          error instanceof Error ? error.message : "분석 중 오류가 발생했어요."
        );
        setFetchState("error");
      }
    }

    analyze();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 연출용 단계 애니메이션 (실제 분석과 별개로 진행)
  useEffect(() => {
    if (isAnimationFinished || fetchState === "error") return;
    const timer = setTimeout(
      () => setCurrentStepIndex((index) => index + 1),
      STEP_DURATION_MS
    );
    return () => clearTimeout(timer);
  }, [currentStepIndex, isAnimationFinished, fetchState]);

  // 애니메이션과 실제 분석이 모두 끝났을 때만 다음 화면으로 이동
  useEffect(() => {
    if (isAnimationFinished && fetchState === "done") {
      const timer = setTimeout(() => router.replace(NEXT_ROUTE), 400);
      return () => clearTimeout(timer);
    }
  }, [isAnimationFinished, fetchState, router]);

  function statusFor(index: number): AnalysisStepStatus {
    if (index < currentStepIndex) return "done";
    if (index === currentStepIndex && !isAnimationFinished) return "active";
    return "pending";
  }

  if (fetchState === "error") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
        <p className="text-base font-bold text-slate-900 dark:text-slate-50">분석에 실패했어요</p>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{errorMessage}</p>
        <button
          type="button"
          onClick={() => router.replace(UPLOAD_ROUTE)}
          className="mt-6 rounded-xl bg-sky-500 px-6 py-3 text-base font-bold text-white"
        >
          다시 업로드하기
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">분석 중</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isConverting ? "파일을 PDF로 바꾸는 중이에요" : "강의계획서를 읽고 있어요"}
          </p>
        </div>
        {isMockMode && (
          <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            테스트 모드
          </span>
        )}
      </div>

      <div className="flex justify-center px-4 py-10">
        <ProgressRing percent={percent}>
          <span className="text-3xl font-bold text-slate-900 dark:text-slate-50">{percent}%</span>
        </ProgressRing>
      </div>

      <div className="px-4">
        {ANALYSIS_STEPS.map((label, index) => (
          <AnalysisStepRow key={label} label={label} status={statusFor(index)} />
        ))}
      </div>

      <div className="mt-auto px-4 pb-8 pt-6">
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
          <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
          강의계획서에서 시험일·과제·평가비율 뽑는 중
        </div>
      </div>
    </div>
  );
}
