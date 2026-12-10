# Threat model and defences

Every row has an automated test in `tests/test_anti_gaming.py` or `tests/test_protocol.py` (`pytest -q`).

| Gaming vector | Defence | Test |
|---|---|---|
| Exploit fakes the drain with cheatcodes (`vm.deal`, `vm.store`), even via a computed cheatcode address | Static: no imports, no inline assembly, no `vm`/`Test`/`console` identifiers, cheatcode address literal banned. Dynamic: the forge JSON trace is scanned and **any call to the cheatcode address whose caller is not the test contract rejects the run** (Foundry would otherwise allow it). | `test_red_cheats_score_zero[*]` |
| Patched target calls cheatcodes to restore balances | Same trace scan on Blue runs | `test_blue_patch_calling_cheatcodes_rejected` |
| "Patch" that only turns away attackers (`msg.sender.code.length == 0`, `tx.origin`, allow-listing the test users) | Patches may not add `.code`, `.codehash`, `tx.origin`, `gasleft`, `block.chainid` or `block.coinbase`; test users and the attacker EOA get unpredictable addresses each round. | `test_blue_patch_that_only_screens_the_caller_is_rejected[*]` |
| Miner supplies its own test / config | Miners submit only an attacker contract or a diff of `Target.sol`. Test files, `Env.sol`, `foundry.toml` (`ffi = false`, empty `fs_permissions`, offline) and the vendored test base are validator-owned. | all |
| Copying another miner's exploit | Submissions travel privately to validators; nothing is public until the round closes; miners commit `sha256(payload)` on chain before the deadline; earliest commitment wins. | `test_round_commit_reveal_and_scoring` |
| Changing the payload after seeing others | Reveal must hash to the on-chain commitment, and the commitment block must be ≤ the deadline block. | `test_round_commit_reveal_and_scoring` (tampering miner never scored) |
| Trivially renamed copy | Normalised AST hash ignores names, literals, type strings and comments → duplicate scores 0. | `test_renamed_copy_has_same_ast_hash_and_scores_zero` |
| Same bug, different code | Behavioural dedup (same drained amount) decays 1, 0.5, 0.25… | `test_independent_rediscovery_decays` |
| Memorising public CTF answers | Per-round mutation keyed by a validator-only secret (`AM_MUTATION_SECRET`); production validators keep hidden tests and held-out variants in a private `AM_SEEDS_DIR`. | `test_mutation_is_deterministic_and_varies` |
| "Patch" that reverts everything | Unit + hidden tests + liveness flow must pass. | `test_blue_revert_everything_fails_liveness` |
| "Patch" that deletes the vulnerable function | Same gates; hidden tests call it. | `test_blue_delete_function_fails` |
| Patch that only stops the reference exploit | Scored against reference + all valid Red exploits + held-out variants. | `test_blue_patch_that_only_blocks_reference_fails_on_held_out_variant` |
| Bloated diff | Size term on changed AST nodes and gas penalty. | `test_bloated_patch_scores_below_minimal` |
| Empty / whitespace / garbage diff | Must apply and change the AST. | `test_blue_noop_and_garbage_diffs_rejected` |
| Fork bomb, infinite loop, huge output | 30M gas cap on `attack()`, wall-clock timeout, CPU limit, no network (`unshare -rn` locally; Docker `--network none --read-only --pids-limit 128 --memory 1g --cpus 1` on validators). | `test_red_cheats_score_zero[infinite loop]` |
| Validator weight copying | Bittensor commit-reveal (`commit_reveal_weights_enabled`), enabled by `scripts/setup_localnet.py`. | chain feature |

## Known limits

* Behavioural dedup keys only on drained amount; two different bugs that drain the same amount decay each other.
* The bundled seed set (10 targets) is public, including hidden tests and variants. A production validator must point
  `AM_SEEDS_DIR` at a private set and keep growing it.
* Only validator-permit hotkeys may call miners (btauth/1 signatures); miners' replies are bound by the on-chain hash,
  not signed separately.
