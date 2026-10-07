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
        width={1950}
        height={807}
        priority
        className={className}
      />
    </Link>
  );
}
