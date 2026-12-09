import Image from "next/image";
import Link from "next/link";

const HOME_ROUTE = "/home";

// 원본 로고(logo/snoti_logo2.png) 비율(1950x807)을 유지한 채 작은 헤더용 마크로 사용한다.
// 탭 화면들(홈/친구/학기/리포트) 왼쪽 위에 공통으로 쓰여서, 눌렀을 때 홈으로 돌아가게 해둔다.
export function Logo({ className = "h-4 w-auto" }: { className?: string }) {
  return (
    <Link href={HOME_ROUTE} aria-label="홈으로">
      <Image
        src="/snoti_logo.png"
        alt="Snoti"
        // 화면엔 h-10(40px, 너비 약 97px)으로 보인다. 원본 크기(1950)를 적으면 Next가 3840px짜리를
        // 받아와 로고가 늦게 떴다 — 고해상도 화면(2배)까지 고려한 표시 크기로 적어 작은 그림을 받게 한다.
        width={194}
        height={80}
        priority
        className={className}
      />
    </Link>
  );
}
