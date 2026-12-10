"""Create and configure the AuditMesh subnet on a local subtensor.

Prereq: scripts/localnet.sh (docker subtensor-localnet, fast blocks, //Alice funded).

  AM_NETWORK=ws://127.0.0.1:9944 python scripts/setup_localnet.py

Steps (each idempotent where the chain allows):
  1. create owner / validator / miner1..3 wallets (unencrypted, data/wallets)
  2. fund them from //Alice
  3. register a subnet owned by `owner`, start_call
  4. set mechanism count = 2, THEN the 60/40 split (count change resets split)
  5. enable commit-reveal weights, register validator + miners, stake validator
Prints the netuid; export it as AM_NETUID.

Owner admin calls are rejected in the last ~10 blocks of a tempo and rate
limited, so every step retries.
"""
from __future__ import annotations

import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import bittensor as bt  # noqa: E402
from bittensor._generated.calls import AdminUtils  # noqa: E402
from bittensor.sp_core import Keypair  # noqa: E402

from auditmesh import envfile  # noqa: E402
from auditmesh.config import settings  # noqa: E402  (also loads backend/.env)
from auditmesh.wallets import load_or_create  # noqa: E402

NETWORK = os.environ.get("AM_NETWORK", "").strip() or "ws://127.0.0.1:9944"
if not NETWORK.startswith(("ws://127.0.0.1", "ws://localhost")):
    raise SystemExit(f"AM_NETWORK={NETWORK!r}: setup_localnet.py funds wallets from //Alice and only runs against "
                     "a local subtensor (ws://127.0.0.1:9944)")
SPLIT = list(settings.split)  # [39321, 26214] == 60/40, sums to 65535


class DevWallet:
    def __init__(self, uri: str):
        k = Keypair.create_from_uri(uri)
        self.coldkey = self.coldkeypub = self.hotkey = k


def retry(desc: str, fn, tries: int = 30, wait: float = 3.0):
    for i in range(tries):
        try:
            out = fn()
            if hasattr(out, "raise_for_failure"):  # the SDK returns failed extrinsics instead of raising
                out.raise_for_failure()
            print(f"  ok   {desc}")
            return out
        except Exception as e:  # noqa: BLE001
            msg = str(e)
            if any(s in msg for s in ("AlreadyRegistered", "HotKeyAlreadyRegistered", "already")):
                print(f"  skip {desc}: {msg[:80]}")
                return None
            print(f"  wait {desc} ({i + 1}/{tries}): {msg[:120]}")
            time.sleep(wait)
    raise SystemExit(f"failed: {desc}")


def main() -> None:
    sub = bt.SyncClient(NETWORK)
    alice = DevWallet("//Alice")
    owner = load_or_create("owner")
    validator = load_or_create("validator")
    miners = [load_or_create(f"miner{i}") for i in (1, 2, 3)]

    print("funding wallets from //Alice")
    for w, amt in [(owner, 5000), (validator, 2000)] + [(m, 100) for m in miners]:
        retry(f"transfer {amt} to {w.name}", lambda w=w, amt=amt: sub.execute(
            bt.Transfer(dest_ss58=w.coldkeypub.ss58_address, amount_tao=amt), alice))

    netuid = os.environ.get("AM_NETUID")
    if not netuid:
        ids = lambda: {int(getattr(s, "netuid", s)) for s in (sub.read("subnets") or [])}
        before = ids()
        retry("register subnet", lambda: sub.execute(bt.RegisterSubnet(hotkey_ss58=owner.hotkey.ss58_address), owner))
        new = sorted(ids() - before)
        if not new:
            raise SystemExit("subnet registration did not create a new netuid; set AM_NETUID to reuse one")
        netuid = new[-1]
    netuid = int(netuid)
    print(f"netuid = {netuid}")
    if envfile.env_path().is_file():
        envfile.set_key("AM_NETUID", str(netuid))
        print(f"  wrote AM_NETUID={netuid} to {envfile.env_path()}")

    retry("start_call", lambda: sub.execute(bt.StartCall(netuid=netuid), owner), tries=120, wait=5)
    retry("mechanism count = 2", lambda: sub.execute(bt.SetMechanismCount(netuid=netuid, mechanism_count=2), owner))
    retry(f"emission split {SPLIT}", lambda: sub.submit_call(
        AdminUtils.sudo_set_mechanism_emission_split(netuid, SPLIT), owner))
    retry("commit-reveal on", lambda: sub.execute(
        bt.SetHyperparameter(netuid=netuid, name="commit_reveal_weights_enabled", value=True), owner))

    for w in [validator] + miners:
        retry(f"register {w.name}", lambda w=w: sub.execute(
            bt.BurnedRegister(netuid=netuid, hotkey_ss58=w.hotkey.ss58_address), w))
    retry("stake validator", lambda: sub.execute(
        bt.AddStake(hotkey_ss58=validator.hotkey.ss58_address, netuid=netuid, amount_tao=1000,
                    slippage_protection=False), validator))

    print("\nstate:")
    print("  mechanism_count:", sub.read("mechanism_count", netuid=netuid))
    print("  emission split :", sub.read("mechanism_emission_split", netuid=netuid))
    print(f"\nexport AM_CHAIN=bittensor AM_NETWORK={NETWORK} AM_NETUID={netuid}")


if __name__ == "__main__":
    main()
