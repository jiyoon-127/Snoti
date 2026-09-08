"use client";

import { usePathname, useRouter } from "next/navigation";
import { FloatingActionButton } from "@/components/ui/FloatingActionButton";
import { PlusIcon } from "@/components/ui/icons";

const QUICK_ADD_ROUTE = "/ai";

// 집중 모드(몰입 화면)와 빠른 입력·시험 단계 화면에서는 "+"가 방해만 되니 숨긴다.
const HIDDEN_PATH_PREFIXES = ["/focus", "/ai", "/exam"];

export function GlobalFab() {
  const pathname = usePathname();
  const router = useRouter();

  const isHidden = HIDDEN_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (isHidden) return null;

  return (
    <FloatingActionButton onClick={() => router.push(QUICK_ADD_ROUTE)} label="빠른 추가">
      <PlusIcon className="h-6 w-6" />
    </FloatingActionButton>
  );
}
