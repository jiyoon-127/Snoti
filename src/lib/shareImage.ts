import { toPng } from "html-to-image";

// DOM 노드를 이미지로 캡처해서, 가능하면 Web Share API(모바일 공유 시트)로 바로 공유하고
// 지원 안 하는 환경(데스크톱 등)에서는 파일 다운로드로 대체한다.
export async function captureAndShare(
  element: HTMLElement,
  fileName: string,
  shareTitle: string
): Promise<void> {
  const dataUrl = await toPng(element, { pixelRatio: 2 });
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], fileName, { type: "image/png" });

  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: shareTitle });
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
