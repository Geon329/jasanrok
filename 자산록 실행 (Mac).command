#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo ""
echo "============================================"
echo "  자산록 로컬 서버를 준비하고 있습니다..."
echo "============================================"
echo ""

if [ ! -f "server.js" ]; then
  echo "[오류] server.js 파일을 찾을 수 없습니다."
  echo "ZIP 압축을 먼저 풀고, 압축을 푼 폴더 안에서 다시 실행해 주세요."
  read -r -p "엔터를 누르면 창이 닫힙니다..."
  exit 1
fi

BUN_BIN=""
if command -v bun >/dev/null 2>&1; then
  BUN_BIN="$(command -v bun)"
elif [ -x "$HOME/.bun/bin/bun" ]; then
  BUN_BIN="$HOME/.bun/bin/bun"
else
  echo "[1/2] 실행 엔진(Bun)이 없어 자동으로 설치합니다. 잠시만 기다려 주세요..."
  curl -fsSL https://bun.sh/install | bash
  if [ -x "$HOME/.bun/bin/bun" ]; then
    BUN_BIN="$HOME/.bun/bin/bun"
  elif command -v bun >/dev/null 2>&1; then
    BUN_BIN="$(command -v bun)"
  fi
fi

if [ -z "$BUN_BIN" ]; then
  echo "[오류] Bun 자동 설치에 실패했습니다. https://bun.sh 에서 설치 후 다시 실행해 주세요."
  read -r -p "엔터를 누르면 창이 닫힙니다..."
  exit 1
fi

if curl -fsS --max-time 1 "http://127.0.0.1:4317/api/state" >/dev/null 2>&1; then
  echo "자산록 서버가 이미 실행 중입니다. 브라우저를 엽니다..."
  open "http://127.0.0.1:4317"
  exit 0
fi

echo "[실행] 서버가 준비되면 브라우저가 자동으로 열립니다."
echo "[안내] 종료하려면 이 터미널 창을 닫거나 Ctrl+C를 누르세요."
echo ""

(
  for _ in $(seq 1 40); do
    if curl -fsS --max-time 1 "http://127.0.0.1:4317/api/state" >/dev/null 2>&1; then
      open "http://127.0.0.1:4317"
      break
    fi
    sleep 0.3
  done
) &

exec "$BUN_BIN" server.js
