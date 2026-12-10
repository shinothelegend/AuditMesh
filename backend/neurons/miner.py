"""AuditMesh miner.

  python -m neurons.miner --wallet miner1 --port 8101 --strategy llm
  AM_CHAIN=bittensor AM_NETWORK=local AM_NETUID=2 python -m neurons.miner ...
"""
from __future__ import annotations

import argparse
import logging

import uvicorn

from auditmesh.chain import MockChain, get_chain
from auditmesh.config import settings, validate
from auditmesh.miner.server import MinerState, create_app
from auditmesh.wallets import load_or_create


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--wallet", required=True)
    ap.add_argument("--hotkey", default="default")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8101)
    ap.add_argument("--external", default=None, help="ip:port validators should use (default host:port)")
    ap.add_argument("--strategy", default="llm", choices=["llm", "reference", "cheater"])
    args = ap.parse_args()
    validate("miner", args.strategy)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")

    wallet = load_or_create(args.wallet, args.hotkey, create=settings.chain_mode != "bittensor")
    chain = get_chain()
    axon = args.external or f"{args.host}:{args.port}"
    if isinstance(chain, MockChain):
        uid = chain.register(wallet.hotkey.ss58_address, wallet.coldkeypub.ss58_address, axon)
        logging.info("mock-registered uid %s at %s", uid, axon)
    else:
        import bittensor as bt
        ip, port = axon.rsplit(":", 1)
        try:
            chain.sub.execute(bt.ServeAxon(netuid=settings.netuid, ip=ip, port=int(port)), wallet).raise_for_failure()
        except Exception as e:  # serving rate limit: already served
            logging.warning("serve_axon: %s", e)
    uvicorn.run(create_app(MinerState(wallet, chain, args.strategy)), host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
