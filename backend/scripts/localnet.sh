#!/usr/bin/env bash
# Local subtensor with fast blocks (0.25s) and funded dev accounts (//Alice ...).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/_env.sh
command -v docker >/dev/null || { echo "docker not found: install Docker Desktop (WSL2 backend) and enable integration for this distro" >&2; exit 1; }
IMAGE="${SUBTENSOR_IMAGE:-ghcr.io/opentensor/subtensor-localnet:devnet-ready}"
docker rm -f am-subtensor >/dev/null 2>&1 || true
docker run -d --name am-subtensor -p 127.0.0.1:9944:9944 -p 127.0.0.1:9945:9945 "$IMAGE"
echo "subtensor localnet starting on ws://127.0.0.1:9944 (docker logs -f am-subtensor)"
