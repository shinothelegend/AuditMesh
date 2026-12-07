# AuditMesh incentive design

AuditMesh is one subnet with two mechanisms (`set-mechanism-count = 2`), each with its own weights and Yuma
Consensus, and an owner-set emission split of **60/40** (`[39321, 26214]`, u16 values summing to 65535).
Every miner holds **one UID** and plays both roles; the validator scores mechanism 0 on exploits and mechanism 1 on
patches and calls `set_weights` once per mechanism (`mechid=0`, `mechid=1`).

The round itself (publish, Red phase, Blue phase, reveal, score) is described step by step in
[architecture.md](architecture.md). This document explains how a submission earns a score and how scores become
weights.

## Red score (mechanism 0)

The miner supplies only an attacker contract. The validator owns the test file, `foundry.toml`, the deployment and
seeding of the target (`Env.sol`) and the invariant check. The attacker is deployed by an EOA with 10 ether and
`attack()` is called with a 30M gas cap.

* Pass = the invariant is broken after `attack()` (for example vault balance < sum of deposits).
* Duplicate normalised AST hash (names, literals, comments stripped) of an earlier valid exploit: **0**.
* Same behaviour (same drained amount) as an earlier valid exploit: **0.5^k** for the k-th rediscovery.
* Order = on-chain commitment block, then receive time. First unique valid exploit: **1**.

## Blue score (mechanism 1)

All gates must pass, otherwise **0**:

1. the diff applies to the exact source and compiles; same contract name; no imports or inline assembly added;
2. public unit tests + hidden unit tests pass;
3. an honest-user liveness flow (deposit / withdraw / borrow / admin hand-over) succeeds and the invariant still holds;
4. every exploit is blocked: the reference exploit, **every valid Red exploit from this round**, and held-out variants
   the miners never see.

Survivors are deduplicated by patched-AST hash and ranked by
`quality = 1/(1 + changedAstNodes/40) × 1/(1 + max(0, gasDelta)/50k)`, normalised so the best patch scores 1.

## From round scores to weights

Each mechanism is scored and weighted on its own, so a miner can earn on Red, on Blue, or on both.

1. **Round score.** Every miner gets a score between 0 and 1 per mechanism for the round (0 if it did not submit,
   its reveal did not match its commitment, or it failed a gate).
2. **Smoothing.** The validator keeps an exponential moving average per miner and mechanism:
   `ema = 0.3 x round_score + 0.7 x previous_ema` (`AM_EMA_ALPHA`). One lucky round is not enough to dominate
   emission, and a miner that stops producing decays towards 0 within a few rounds. If a UID is re-registered to a
   new hotkey, its history resets to 0.
3. **Normalisation.** The EMAs of one mechanism are divided by their sum, giving weights that add up to 1.
4. **Weights on chain.** The validator calls `set_weights(mechid=0)` with the Red weights and `set_weights(mechid=1)`
   with the Blue weights, under Bittensor commit-reveal. Yuma Consensus runs per mechanism, and the subnet's
   emission is split 60/40 between the two.

Example from a 10-round run with two honest miners and one cheater: the honest miners ended with Red weights of about
0.72 and 0.28 and Blue weights of about 0.59 and 0.41 (whoever committed first wins ties on identical answers), and
the cheater ended at 0 on both.

## Why Red and Blue reinforce each other

Blue patches are tested against the Red exploits of the same round, so a strong Red mechanism makes the Blue
mechanism harder to satisfy with a narrow fix, and a Red miner gains nothing from submitting an exploit that a
known patch already blocks. Mutating targets every round, with a validator-only seed, stops both sides from
answering from memory.
