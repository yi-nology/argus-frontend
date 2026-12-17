#!/usr/bin/env bash
# archify-check.sh —— 前端仓 Archify 架构图校验与可选静态结构诊断。
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IR_FILE="$REPO_ROOT/docs/architecture/argus-frontend.architecture.json"
LANG_OPT="ts"
RENDER_DIR=""
ANALYSIS_DIR=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ir) IR_FILE="$2"; shift 2 ;;
    --language) LANG_OPT="$2"; shift 2 ;;
    --render) RENDER_DIR="$2"; shift 2 ;;
    --code-analysis) ANALYSIS_DIR="$2"; shift 2 ;;
    *) echo "unknown flag: $1" >&2; exit 2 ;;
  esac
done

ARCHIFY_BIN="${ARGUS_ARCHIFY_BIN:-}"
if [[ -z "$ARCHIFY_BIN" ]]; then
  if command -v archify >/dev/null 2>&1; then
    ARCHIFY_BIN="$(command -v archify)"
  else
    echo "archify-check: 未找到 archify CLI（请设置 ARGUS_ARCHIFY_BIN 或在 PATH 安装 archify）" >&2
    exit 2
  fi
fi

run_archify() {
  if [[ "$ARCHIFY_BIN" == *.mjs ]]; then
    node "$ARCHIFY_BIN" "$@"
  else
    "$ARCHIFY_BIN" "$@"
  fi
}

echo "==> Archify validate: $IR_FILE" >&2
run_archify validate architecture "$IR_FILE" --quality showcase --json

if [[ -n "$RENDER_DIR" ]]; then
  mkdir -p "$RENDER_DIR"
  echo "==> Archify deliver: $RENDER_DIR/argus-frontend-architecture.html" >&2
  run_archify deliver architecture "$IR_FILE" "$RENDER_DIR/argus-frontend-architecture.html" --quality showcase --no-update-notice --json
fi

if [[ -n "$ANALYSIS_DIR" ]]; then
  mkdir -p "$ANALYSIS_DIR"
  CFG="$REPO_ROOT/docs/architecture/analysis.config.json"
  echo "==> Archify code-analysis check ($LANG_OPT): $ANALYSIS_DIR" >&2
  if [[ -f "$CFG" ]]; then
    run_archify code-analysis check "$REPO_ROOT" --language "$LANG_OPT" --config "$CFG" --fail-on never --out "$ANALYSIS_DIR" --json
  else
    run_archify code-analysis check "$REPO_ROOT" --language "$LANG_OPT" --fail-on never --out "$ANALYSIS_DIR" --json
  fi
fi
