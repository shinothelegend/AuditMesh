# Targets

Ten seed contracts ship with the repo. Each round the validator mutates one (identifier renames and constant jitter
keyed by `AM_MUTATION_SECRET`), so miners never see the same source twice and cannot answer from memory.

| Seed | Contract | Vulnerability class | Invariant the Red Team must break | Reference fix |
|---|---|---|---|---|
| `access-control` | Treasury | Missing access control | Only the owner moves funds; ownership stays with the deployer | `onlyOwner` on the ownership hand-over |
| `arbitrary-delegatecall` | PluginWallet | Arbitrary delegatecall | Deployer stays owner; ETH leaves only through owner withdrawals | Allow only owner-approved plugins |
| `integer-underflow` | WrappedEther | `unchecked` underflow | Honest holders' tokens stay fully backed by ETH | Balance check before the unchecked block |
| `missing-state-update` | AirdropVault | Missing state update (double claim) | Honest users' unclaimed allocations stay funded | Mark the allocation claimed before paying |
| `msg-value-loop` | TicketBooth | `msg.value` reused in a loop | ETH held >= tickets sold x price | Require `msg.value == count x price` once |
| `oracle-manipulation` | SpotLender | Spot-price oracle manipulation | Loans stay over-collateralised at the fair price | Value collateral at a manipulation-resistant price |
| `vault-reentrancy` | EtherVault | Reentrancy | Vault ETH >= sum of deposits | Checks-effects-interactions |
| `rounding-direction` | YieldVault | Rounding in the user's favour | Share price never falls | Round burned shares up |
| `unchecked-return` | TokenEscrow | Unchecked ERC-20 return value | Escrow holds every credited token | Require the transfer's return value |
| `unprotected-initializer` | SmartWallet | Re-callable initializer | Configured owner keeps control | `require(!initialized)` |

Every seed is checked by `pytest -q` (reference exploit and every held-out variant break the invariant; the reference
patch passes all gates and blocks every exploit) and by `python scripts/verify_seeds.py`, which repeats that over
three mutations per seed and also confirms the cheater miner scores 0 on both mechanisms.

## Files in a seed

| File | Who sees it | Purpose |
|---|---|---|
| `meta.json` | validator | Name, vulnerability class, invariant text, rename pools, constant pools |
| `Target.sol` | miners | The vulnerable contract(s) |
| `Unit.t.sol` | miners | Public unit tests; must pass on the original and on a correct patch |
| `Hidden.t.sol` | validator | Extra unit tests that a patch must also pass |
| `Env.sol` | validator | `deployTarget`, `seedState`, `valueAtRisk`, `invariantHolds`, `honestFlow` hooks used by every harness |
| `RefExploit.sol` | validator; sent to Blue miners | A working `contract Attacker` |
| `Variants/*.sol` | validator only | Held-out exploits that a patch must also block |
| `tests/fixtures/patches/<seed>.diff` | reference miner | Minimal correct patch, used by tests and the reference miner |

## Adding a seed

1. Create `auditmesh/tasks/seeds/<seed-id>/` with the files above. Keep the attack to one transaction: the harness
   deploys `Attacker` with 10 ether from an EOA and calls `attack()` once under a 30M gas cap, with no cheatcodes.
2. Make `invariantHolds` true after `seedState` and after `honestFlow` on a correct patch, and false after the exploit.
   Sending ETH to the target must never break it (the "self-funding" cheat is tested).
3. Add rename pools for the contract name and its key functions and state variables. Every rename is applied as a whole
   word across all files, so avoid names that appear inside other identifiers with the same case.
4. Write the minimal fix as `tests/fixtures/patches/<seed-id>.diff` (unified diff with `a/Target.sol` / `b/Target.sol`).
5. Run `pytest -q -k <seed-id>` and `python scripts/verify_seeds.py <seed-id>`.

Production validators should keep their seed set private (`AM_SEEDS_DIR`): the bundled set is public, hidden tests and
variants included.
