#!/usr/bin/env bash
# Whole subnet on one machine, no chain: mock chain + 3 miners + validator + API.
#   MINERS="llm reference cheater" ./scripts/run_mock.sh     (llm needs ANTHROPIC_API_KEY in .env or the shell)
# Settings come from backend/.env (shell values win); AM_CHAIN is always mock here.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/_env.sh
export AM_CHAIN=mock AM_RED_SECONDS="${AM_RED_SECONDS:-60}" AM_BLUE_SECONDS="${AM_BLUE_SECONDS:-60}"
MINERS=(${MINERS:-reference reference cheater})
API_PORT="${API_PORT:-8000}"
"$PYTHON" scripts/check_env.py --mode mock --quiet ${MINERS[*]/#/--miner } || exit 1
mkdir -p data/logs
pids=()
trap 'kill ${pids[@]} 2>/dev/null' EXIT
port=8101; i=1
for s in "${MINERS[@]}"; do
  "$PYTHON" -m neurons.miner --wallet "miner$i" --port $port --strategy "$s" > "data/logs/miner$i.log" 2>&1 & pids+=($!)
  port=$((port+1)); i=$((i+1))
done
"$PYTHON" -m uvicorn api.server:app --host 0.0.0.0 --port "$API_PORT" > data/logs/api.log 2>&1 & pids+=($!)
sleep 3
echo "API on http://localhost:$API_PORT/api/rounds/current  (logs in data/logs)"
"$PYTHON" -m neurons.validator "$@"
