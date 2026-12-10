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
from bittensor import storage as st  # noqa: E402
from bittensor._generated.calls import AdminUtils, SubtensorModule, Sudo  # noqa: E402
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
    # Read the storage map directly: sub.read("subnets") needs storage the public localnet image does not have.
    ids = lambda: {int(n) for n, added in sub.query_map(st.SubtensorModule.NetworksAdded) if added}
    if netuid and int(netuid) not in ids():
        print(f"  AM_NETUID={netuid} does not exist on this chain (new localnet?); registering a new subnet")
        netuid = None
    if not netuid:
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
    # Localnet cycles are 10 blocks, the same as the default freeze window, which would block nearly every admin call.
    retry("admin freeze window = 0 (local sudo)", lambda: sub.submit_call(
        Sudo.sudo(sub.compose(AdminUtils.sudo_set_admin_freeze_window(0))), alice))
    # UIDs x mechanisms must stay <= 256.
    retry("max UIDs = 128", lambda: sub.submit_call(AdminUtils.sudo_set_max_allowed_uids(netuid, 128), owner))
    retry("mechanism count = 2", lambda: sub.execute(bt.SetMechanismCount(netuid=netuid, mechanism_count=2), owner))
    retry(f"emission split {SPLIT}", lambda: sub.submit_call(
        AdminUtils.sudo_set_mechanism_emission_split(netuid, SPLIT), owner))
    retry("commit-reveal on", lambda: sub.execute(
        bt.SetHyperparameter(netuid=netuid, name="commit_reveal_weights_enabled", value=True), owner))
    # The image's 10-block (2.5s) cycle is shorter than a drand round, so weight commits are rejected, and a validator
    # counts as inactive after ~35s, which zeroes incentives. 100 blocks (25s) fixes both.
    retry("tempo = 100 blocks (local sudo)", lambda: sub.submit_call(
        Sudo.sudo(sub.compose(AdminUtils.sudo_set_tempo(netuid, 100))), alice))

    for w in [validator] + miners:
        # Raw calls: the SDK intent pre-checks read storage (CollateralLockShare) that the public localnet lacks.
        retry(f"register {w.name}", lambda w=w: sub.submit_call(
            SubtensorModule.burned_register(netuid, w.hotkey.ss58_address), w))
    retry("stake validator", lambda: sub.submit_call(
        SubtensorModule.add_stake(validator.hotkey.ss58_address, netuid, 1000 * 10**9), validator))  # rao

    print("\nstate:")
    print("  mechanism_count:", sub.read("mechanism_count", netuid=netuid))
    print("  emission split :", sub.read("mechanism_emission_split", netuid=netuid))
    print(f"\nexport AM_CHAIN=bittensor AM_NETWORK={NETWORK} AM_NETUID={netuid}")


if __name__ == "__main__":
    main()
