// 휴대폰 카메라 사진은 보통 3000px 넘게 찍히는데, Gemini는 이미지를 해상도 기준으로
// 토큰을 매겨서 사진이 클수록 분석 비용(토큰)이 확 늘어난다. 글씨를 읽는 데는 이 정도
// 크기면 충분해서, AI에 보내기 전에 브라우저에서 미리 줄인다. (강의계획서 업로드, 퀵애드
// 사진 인식 등 이미지를 Gemini에 보내는 곳이라면 어디서든 공용으로 쓴다.)
const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_QUALITY = 0.85;

export async function resizeImageFile(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", IMAGE_QUALITY)
  );
  if (!blob) return file;

  const newName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], newName, { type: "image/jpeg" });
}
