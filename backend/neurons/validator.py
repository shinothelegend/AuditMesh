"""AuditMesh validator: runs rounds forever.

  python -m neurons.validator --wallet validator
  AM_CHAIN=bittensor AM_NETWORK=local AM_NETUID=2 python -m neurons.validator ...
"""
from __future__ import annotations

import argparse
import logging
import time

from auditmesh.chain import MockChain, get_chain
from auditmesh.config import settings, validate
from auditmesh.rounds import RoundRunner
from auditmesh.store import Store
from auditmesh.wallets import load_or_create


def wait_for_permit(chain, hotkey: str, sleep=time.sleep) -> None:
    """Miners only accept tasks from a neuron holding a validator permit, which a freshly staked validator
    gets at the next epoch. Starting a round earlier would score nobody."""
    waited = 0
    while not any(n.hotkey == hotkey and n.is_validator for n in chain.state().neurons):
        if waited % 60 == 0:
            logging.getLogger("auditmesh.validator").info(
                "waiting for the validator permit (needs %s TAO staked, granted at the next epoch)",
                settings.min_validator_stake)
        sleep(5)
        waited += 5


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--wallet", default="validator")
    ap.add_argument("--hotkey", default="default")
    ap.add_argument("--rounds", type=int, default=0, help="stop after N rounds (0 = forever)")
    ap.add_argument("--seed", default=None, help="force one seed target")
    ap.add_argument("--pause", type=float, default=5.0, help="seconds between rounds")
    args = ap.parse_args()
    validate("validator")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")

    wallet = load_or_create(args.wallet, args.hotkey, create=settings.chain_mode != "bittensor")
    chain = get_chain()
    if isinstance(chain, MockChain):
        chain.register(wallet.hotkey.ss58_address, wallet.coldkeypub.ss58_address, None, is_validator=True, stake=1000.0)
    store = Store()
    runner = RoundRunner(wallet, chain, store)
    done = len(store.rounds(10_000))
    wait_for_permit(chain, wallet.hotkey.ss58_address)
    runner.publish_metagraph()
    n = 0
    while not args.rounds or n < args.rounds:
        runner.run(done + n, args.seed)
        n += 1
        time.sleep(args.pause)


if __name__ == "__main__":
    main()
