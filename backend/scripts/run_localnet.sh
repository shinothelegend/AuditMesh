#!/usr/bin/env bash
# Run the subnet against a local subtensor after scripts/setup_localnet.py (which writes AM_NETUID to .env).
#   ./scripts/run_localnet.sh --rounds 0
# Settings come from backend/.env (shell values win); AM_CHAIN is always bittensor here.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/_env.sh
export AM_CHAIN=bittensor AM_NETWORK="${AM_NETWORK:-ws://127.0.0.1:9944}"
: "${AM_NETUID:?AM_NETUID is not set: run scripts/setup_localnet.py (it writes AM_NETUID to backend/.env) or export it}"
export AM_NETUID
MINERS=(${MINERS:-reference llm cheater})
API_PORT="${API_PORT:-8000}"
# The chain rejects loopback axon addresses, so miners listen on this machine's private interface instead.
AXON_HOST="${AM_AXON_HOST:-$(hostname -I | awk '{print $1}')}"
"$PYTHON" scripts/check_env.py --mode localnet --quiet ${MINERS[*]/#/--miner } || exit 1
mkdir -p data/logs
pids=()
trap 'kill ${pids[@]} 2>/dev/null' EXIT
port=8101; i=1
for s in "${MINERS[@]}"; do
  "$PYTHON" -m neurons.miner --wallet "miner$i" --host "$AXON_HOST" --port $port --strategy "$s" > "data/logs/miner$i.log" 2>&1 & pids+=($!)
  port=$((port+1)); i=$((i+1))
done
"$PYTHON" -m uvicorn api.server:app --host 0.0.0.0 --port "$API_PORT" > data/logs/api.log 2>&1 & pids+=($!)
# Miners take a few seconds to import and register; the first round must not start before they listen.
for p in $(seq 8101 $((port-1))); do
  for _ in $(seq 60); do curl -sf -m 2 "http://$AXON_HOST:$p/health" >/dev/null && break; sleep 1; done
done
"$PYTHON" -m neurons.validator "$@"
