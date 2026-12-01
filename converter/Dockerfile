# 강의계획서 변환 서버 (작업명세서 #27). Railway에서 이 폴더(converter/)를 루트로 배포한다.
# Debian 13(trixie) — 한글 파일을 읽게 해주는 libreoffice-h2orestart(Java 포함)가 이 버전에 들어 있다.
FROM node:22-trixie-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      libreoffice-writer libreoffice-impress \
      libreoffice-h2orestart default-jre-headless \
      fonts-noto-cjk fonts-nanum \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.js ./

ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
