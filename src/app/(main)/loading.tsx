import { Spinner } from "@/components/ui/Spinner";

// Next.js가 탭 전환(라우트 이동) 중 새 화면이 아직 준비되기 전에 자동으로 보여주는 화면.
// 각 페이지 안의 "데이터 로딩 중" 스피너와 똑같은 컴포넌트를 써서, 탭을 누른 순간부터
// 화면이 완성될 때까지 끊김 없이 같은 스피너가 이어지도록 한다.
export default function MainLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner />
    </div>
  );
}
