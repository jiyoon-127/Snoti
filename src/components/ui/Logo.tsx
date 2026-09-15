import Image from "next/image";

// 원본 로고(logo/snoti_logo2.png) 비율(1950x807)을 유지한 채 작은 헤더용 마크로 사용한다.
export function Logo({ className = "h-4 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/snoti_logo.png"
      alt="Snoti"
      width={1950}
      height={807}
      priority
      className={className}
    />
  );
}
