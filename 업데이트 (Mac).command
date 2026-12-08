#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo ""
echo "============================================"
echo "  자산록 최신 버전 업데이트 (GitHub)"
echo "============================================"
echo ""

if [ ! -f "server.js" ]; then
  echo "[오류] server.js 파일을 찾을 수 없습니다."
  echo "이 파일을 기존 자산록 폴더 안에 넣고 실행해 주세요."
  read -r -p "엔터를 누르면 창이 닫힙니다..."
  exit 1
fi

echo "[1/3] GitHub에서 최신 코드를 내려받는 중입니다..."
echo "      (기존 잔고 DB와 증권사 API 키는 안전하게 유지됩니다)"
echo ""

TMP_DIR="$(mktemp -d)"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

curl -fsSL "https://github.com/Geon329/jasanrok/archive/refs/heads/main.zip" -o "$TMP_DIR/main.zip"
unzip -q "$TMP_DIR/main.zip" -d "$TMP_DIR"
SRC="$TMP_DIR/jasanrok-main"

if [ ! -f "$SRC/server.js" ]; then
  echo "[오류] 다운로드한 패키지가 올바르지 않습니다."
  read -r -p "엔터를 누르면 창이 닫힙니다..."
  exit 1
fi

if command -v lsof >/dev/null 2>&1; then
  PIDS="$(lsof -tiTCP:4317 -sTCP:LISTEN 2>/dev/null || true)"
  if [ -n "$PIDS" ]; then
    kill $PIDS 2>/dev/null || true
    sleep 0.5
  fi
fi

FILES=(
  "package.json"
  "server.js"
  "db.js"
  "brokers.js"
  "calculations.js"
  "public/index.html"
  "public/style.css"
  "public/app.js"
  "samples/kiwoom.csv"
  "samples/korea-investment.csv"
  "samples/nh.csv"
  "읽어주세요.txt"
  "자산록 실행.bat"
  "자산록 실행 (Mac).command"
  "자동실행 켜기.bat"
  "자동실행 끄기.bat"
  "업데이트.bat"
  "업데이트 (Mac).command"
)

COUNT=0
for rel in "${FILES[@]}"; do
  if [ -f "$SRC/$rel" ]; then
    mkdir -p "$(dirname "$rel")"
    cp -f "$SRC/$rel" "$rel"
    COUNT=$((COUNT + 1))
  fi
done

chmod +x "자산록 실행 (Mac).command" "업데이트 (Mac).command" 2>/dev/null || true

echo "[2/3] 코드 업데이트 완료 (${COUNT}개 파일 갱신)"
echo "      기존 data/assets.sqlite 및 API 키는 변경되지 않았습니다."
echo ""
echo "[3/3] 최신 버전으로 자산록을 다시 시작합니다..."
exec "./자산록 실행 (Mac).command"
