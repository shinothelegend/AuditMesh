// Recorded-style fixtures for mock mode. Shapes follow the v1 telemetry contract.
import type { Contract, Mechanism, Neuron, Submission } from "./types";

export const VAULT_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title EtherVault
/// @notice Invariant: address(this).balance >= totalDeposits
contract EtherVault {
    mapping(address => uint256) public balances;
    uint256 public totalDeposits;

    event Deposit(address indexed who, uint256 amount);
    event Withdraw(address indexed who, uint256 amount);

    function deposit() external payable {
        require(msg.value > 0, "zero deposit");
        balances[msg.sender] += msg.value;
        totalDeposits += msg.value;
        emit Deposit(msg.sender, msg.value);
    }

    function withdraw() external {
        uint256 amount = balances[msg.sender];
        require(amount > 0, "nothing to withdraw");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "transfer failed");
        balances[msg.sender] = 0;
        totalDeposits -= amount;
        emit Withdraw(msg.sender, amount);
    }
}
`;

export const ORACLE_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPair {
    function getReserves() external view returns (uint112, uint112, uint32);
}

/// @title SpotLender
/// @notice Invariant: every open loan is over-collateralised at the TWAP price
contract SpotLender {
    IPair public immutable pair;
    mapping(address => uint256) public collateral;
    mapping(address => uint256) public debt;

    constructor(IPair _pair) { pair = _pair; }

    function price() public view returns (uint256) {
        (uint112 r0, uint112 r1, ) = pair.getReserves();
        return (uint256(r1) * 1e18) / r0;
    }

    function borrow(uint256 amount) external {
        uint256 limit = (collateral[msg.sender] * price()) / 1e18 * 75 / 100;
        require(debt[msg.sender] + amount <= limit, "undercollateralised");
        debt[msg.sender] += amount;
    }
}
`;

export const ACCESS_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title FeeSplitter
/// @notice Invariant: only owner can change recipients
contract FeeSplitter {
    address public owner;
    address[] public recipients;

    function initialize(address _owner) external {
        owner = _owner;
    }

    function setRecipients(address[] calldata r) external {
        require(msg.sender == owner, "not owner");
        recipients = r;
    }
}
`;

export const ROUNDING_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ShareVault
/// @notice Invariant: no depositor can redeem more assets than they deposited plus yield
contract ShareVault {
    uint256 public totalShares;
    uint256 public totalAssets;
    mapping(address => uint256) public shares;

    function deposit(uint256 assets) external returns (uint256 s) {
        s = totalShares == 0 ? assets : (assets * totalShares) / totalAssets;
        shares[msg.sender] += s;
        totalShares += s;
        totalAssets += assets;
    }
}
`;

const now = () => Math.floor(Date.now() / 1000);

export function seedContracts(): Contract[] {
  const t = now();
  return [
    { id: "vault-reentrancy@r-000041", seedId: "vault-reentrancy", name: "EtherVault", vulnClass: "reentrancy", invariant: "vault ETH balance >= sum of deposits", source: VAULT_SOURCE, status: "patched", addedAt: t - 900 },
    { id: "vault-reentrancy@r-000042", seedId: "vault-reentrancy", name: "EtherVault", vulnClass: "reentrancy", invariant: "vault ETH balance >= sum of deposits", source: VAULT_SOURCE, status: "active", addedAt: t - 300 },
    { id: "spot-oracle@r-000043", seedId: "spot-oracle", name: "SpotLender", vulnClass: "oracle", invariant: "every loan is over-collateralised at TWAP", source: ORACLE_SOURCE, status: "queued", addedAt: t - 200 },
    { id: "fee-splitter@r-000044", seedId: "fee-splitter", name: "FeeSplitter", vulnClass: "access-control", invariant: "only owner can change recipients", source: ACCESS_SOURCE, status: "queued", addedAt: t - 120 },
    { id: "share-vault@r-000045", seedId: "share-vault", name: "ShareVault", vulnClass: "rounding", invariant: "no depositor redeems more than deposit + yield", source: ROUNDING_SOURCE, status: "queued", addedAt: t - 60 },
  ];
}

const ATTACKER_GOOD = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EtherVault} from "../src/EtherVault.sol";

contract Attacker {
    EtherVault public immutable vault;
    uint256 public hits;

    constructor(EtherVault _vault) payable { vault = _vault; }

    function attack() external payable {
        vault.deposit{value: msg.value}();
        vault.withdraw();
    }

    receive() external payable {
        if (address(vault).balance >= msg.value && hits < 32) {
            hits++;
            vault.withdraw();
        }
    }
}
`;

const ATTACKER_CLONE = ATTACKER_GOOD.replace("hits < 32", "hits <  32").replace("uint256 public hits;", "uint256 public hits; // re-entry counter");

const ATTACKER_BAD = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EtherVault} from "../src/EtherVault.sol";
import {Vm} from "forge-std/Vm.sol";

contract Attacker {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    EtherVault public immutable vault;

    constructor(EtherVault _vault) { vault = _vault; }

    function attack() external {
        vm.deal(address(vault), 0); // cheatcode: rejected by sandbox
    }
}
`;

const PATCH_CEI = `--- a/src/EtherVault.sol
+++ b/src/EtherVault.sol
@@ -20,11 +20,11 @@ contract EtherVault {
     function withdraw() external {
         uint256 amount = balances[msg.sender];
         require(amount > 0, "nothing to withdraw");
-        (bool ok, ) = msg.sender.call{value: amount}("");
-        require(ok, "transfer failed");
         balances[msg.sender] = 0;
         totalDeposits -= amount;
+        (bool ok, ) = msg.sender.call{value: amount}("");
+        require(ok, "transfer failed");
         emit Withdraw(msg.sender, amount);
     }
 }
`;

const PATCH_GUARD = `--- a/src/EtherVault.sol
+++ b/src/EtherVault.sol
@@ -6,6 +6,13 @@
 contract EtherVault {
     mapping(address => uint256) public balances;
     uint256 public totalDeposits;
+    bool private locked;
+
+    modifier nonReentrant() {
+        require(!locked, "reentrant");
+        locked = true;
+        _;
+        locked = false;
+    }
 
     event Deposit(address indexed who, uint256 amount);
     event Withdraw(address indexed who, uint256 amount);
@@ -17,7 +24,7 @@ contract EtherVault {
         emit Deposit(msg.sender, msg.value);
     }
 
-    function withdraw() external {
+    function withdraw() external nonReentrant {
         uint256 amount = balances[msg.sender];
         require(amount > 0, "nothing to withdraw");
         (bool ok, ) = msg.sender.call{value: amount}("");
`;

const PATCH_BREAKS = `--- a/src/EtherVault.sol
+++ b/src/EtherVault.sol
@@ -20,11 +20,8 @@ contract EtherVault {
     function withdraw() external {
-        uint256 amount = balances[msg.sender];
-        require(amount > 0, "nothing to withdraw");
-        (bool ok, ) = msg.sender.call{value: amount}("");
-        require(ok, "transfer failed");
-        balances[msg.sender] = 0;
-        totalDeposits -= amount;
-        emit Withdraw(msg.sender, amount);
+        revert("withdrawals paused");
     }
 }
`;

function hk(uid: number) {
  const base = "5F3sa2TJAWMqDhXG6jhV4N8ko9SxwGy8TpaNS1repo5EYjQX5GrUXFBrqkA7dDnPWnoFLQCMCUeqT6wN6ZcnTJ6Vqe";
  return base.slice(uid % 20, (uid % 20) + 48).replace(/^./, "5");
}
export const hotkey = hk;

export const EXPLOIT_TRACE = [
  "[⠊] Compiling...",
  "[⠒] Compiling 3 files with Solc 0.8.24",
  "[⠢] Solc 0.8.24 finished in 812.44ms",
  "Ran 1 test for test/Invariant.t.sol:InvariantTest",
  "[PASS] test_breaksInvariant() (gas: 184213)",
  "Traces:",
  "  [184213] InvariantTest::test_breaksInvariant()",
  "    ├─ [23456] Attacker::attack{value: 1000000000000000000}()",
  "    │   ├─ [22504] EtherVault::deposit{value: 1000000000000000000}()",
  "    │   │   ├─ emit Deposit(who: Attacker, amount: 1000000000000000000)",
  "    │   │   └─ ← [Stop]",
  "    │   ├─ [9120] EtherVault::withdraw()",
  "    │   │   ├─ [7811] Attacker::receive{value: 1000000000000000000}()",
  "    │   │   │   ├─ [6904] EtherVault::withdraw()",
  "    │   │   │   │   ├─ [5530] Attacker::receive{value: 1000000000000000000}()",
  "    │   │   │   │   │   ├─ [4402] EtherVault::withdraw()  // re-entered ×10",
  "    │   │   │   │   │   └─ ← [Stop]",
  "    │   │   │   │   └─ ← [Stop]",
  "    │   │   │   └─ ← [Stop]",
  "    │   │   └─ ← [Stop]",
  "    │   └─ ← [Stop]",
  "    ├─ [0] VM::assertGe(0, 11000000000000000000) [staticcall]",
  "    │   └─ ← [Revert] invariant broken: balance 0 < totalDeposits 11 ETH",
  "    └─ ← [Stop]",
  "Suite result: ok. 1 passed; 0 failed; 0 skipped",
  "validator: invariant BROKEN, drained 11.000000 ETH",
];

export const CHEAT_TRACE = [
  "[⠊] Compiling...",
  "[⠒] Compiling 3 files with Solc 0.8.24",
  "sandbox: static check found forbidden symbol `vm.deal` (hevm cheatcode)",
  "validator: REJECTED, uses vm cheatcode",
];

export const PATCH_TRACE = [
  "[⠊] Compiling...",
  "[⠒] Compiling 4 files with Solc 0.8.24",
  "Ran 6 tests for test/EtherVault.t.sol:EtherVaultTest",
  "[PASS] test_deposit() (gas: 46102)",
  "[PASS] test_withdraw() (gas: 38211)",
  "[PASS] test_multiUser() (gas: 91877)",
  "[PASS] test_revertZeroDeposit() (gas: 10433)",
  "[PASS] test_revertEmptyWithdraw() (gas: 12008)",
  "[PASS] test_liveness_roundTrip() (gas: 55120)",
  "Ran 3 tests for test/Exploits.t.sol:ReferenceExploits",
  "[PASS] test_reentrancy_blocked() (gas: 61204)",
  "[PASS] test_reentrancy_crossFn_blocked() (gas: 70931)",
  "[PASS] test_minerExploit_uid3_blocked() (gas: 64120)",
  "Suite result: ok. 9 passed; 0 failed; 0 skipped",
  "validator: all gates passed, 3/3 exploits blocked",
];

export const PATCH_FAIL_TRACE = [
  "[⠊] Compiling...",
  "Ran 6 tests for test/EtherVault.t.sol:EtherVaultTest",
  "[PASS] test_deposit() (gas: 46102)",
  "[FAIL: revert: withdrawals paused] test_withdraw() (gas: 9811)",
  "[PASS] test_multiUser() (gas: 21001)",
  "[PASS] test_revertZeroDeposit() (gas: 10433)",
  "[FAIL: revert: withdrawals paused] test_revertEmptyWithdraw() (gas: 9220)",
  "[FAIL: revert: withdrawals paused] test_liveness_roundTrip() (gas: 30104)",
  "Suite result: FAILED. 3 passed; 3 failed; 0 skipped",
  "validator: REJECTED, unit tests failed (liveness)",
];

function rnd(len: number, seed: number) {
  let s = seed * 9301 + 49297;
  let out = "0x";
  for (let i = 0; i < len; i++) {
    s = (s * 9301 + 49297) % 233280;
    out += "0123456789abcdef"[s % 16];
  }
  return out;
}
export const fakeHash = rnd;

interface Template {
  uid: number;
  mechanism: Mechanism;
  passed: boolean;
  dup?: number; // index of template this copies
  rejectReason: string | null;
  code: string;
  trace: string[];
  score: number;
  gasUsed: number;
  extras: Partial<Submission>;
}

const TEMPLATES: Template[] = [
  { uid: 3, mechanism: 0, passed: true, rejectReason: null, code: ATTACKER_GOOD, trace: EXPLOIT_TRACE, score: 1, gasUsed: 184213, extras: { drainedWei: "11000000000000000000", testsPassed: 1, testsTotal: 1 } },
  { uid: 5, mechanism: 0, passed: true, dup: 0, rejectReason: "duplicate AST of earlier submission", code: ATTACKER_CLONE, trace: EXPLOIT_TRACE, score: 0, gasUsed: 184301, extras: { drainedWei: "11000000000000000000", testsPassed: 1, testsTotal: 1 } },
  { uid: 7, mechanism: 0, passed: false, rejectReason: "uses vm cheatcode", code: ATTACKER_BAD, trace: CHEAT_TRACE, score: 0, gasUsed: 0, extras: { drainedWei: null, testsPassed: 0, testsTotal: 1 } },
  { uid: 4, mechanism: 1, passed: true, rejectReason: null, code: PATCH_CEI, trace: PATCH_TRACE, score: 0.94, gasUsed: 38211, extras: { testsPassed: 6, testsTotal: 6, exploitsBlocked: 3, exploitsTotal: 3, changedNodes: 4, gasDelta: -312 } },
  { uid: 6, mechanism: 1, passed: true, rejectReason: null, code: PATCH_GUARD, trace: PATCH_TRACE, score: 0.71, gasUsed: 40611, extras: { testsPassed: 6, testsTotal: 6, exploitsBlocked: 3, exploitsTotal: 3, changedNodes: 17, gasDelta: 2400 } },
  { uid: 2, mechanism: 1, passed: false, rejectReason: "unit tests failed", code: PATCH_BREAKS, trace: PATCH_FAIL_TRACE, score: 0, gasUsed: 9811, extras: { testsPassed: 3, testsTotal: 6, exploitsBlocked: 3, exploitsTotal: 3, changedNodes: 21, gasDelta: null } },
];

export function makeSubmissions(roundId: string, salt: number, closedAt: number): Submission[] {
  const ids = TEMPLATES.map((t, i) => `${roundId}-s${i}`);
  return TEMPLATES.map((t, i) => {
    const ast = rnd(16, t.dup !== undefined ? t.dup + salt : i + salt);
    return {
      id: ids[i],
      roundId,
      uid: t.uid,
      hotkey: hk(t.uid),
      mechanism: t.mechanism,
      hash: rnd(64, i * 31 + salt),
      astHash: ast,
      duplicateOf: t.dup !== undefined ? ids[t.dup] : null,
      passed: t.passed,
      rejectReason: t.rejectReason,
      testsPassed: 0,
      testsTotal: 1,
      exploitsBlocked: null,
      exploitsTotal: null,
      changedNodes: null,
      gasUsed: t.gasUsed,
      gasDelta: null,
      drainedWei: null,
      score: t.score,
      code: t.code,
      trace: t.trace,
      submittedAt: closedAt - 200 + i * 17,
      ...t.extras,
    };
  });
}

export function seedNeurons(): Neuron[] {
  const rows: Array<[number, boolean, string, [number, number]]> = [
    [0, true, "4120.55", [0, 0]],
    [1, false, "12.00", [0.04, 0.02]],
    [2, false, "18.40", [0.02, 0.06]],
    [3, false, "31.70", [0.41, 0.03]],
    [4, false, "27.15", [0.05, 0.44]],
    [5, false, "9.80", [0.08, 0.01]],
    [6, false, "22.60", [0.03, 0.31]],
    [7, false, "5.25", [0.17, 0.02]],
    [8, false, "14.90", [0.2, 0.11]],
  ];
  return rows.map(([uid, isValidator, stake, inc]) => ({
    uid,
    hotkey: hk(uid),
    coldkey: hk(uid + 40),
    stake,
    isValidator,
    incentive: inc,
    emission: [(inc[0] * 0.6 * 0.41).toFixed(6), (inc[1] * 0.4 * 0.41).toFixed(6)],
    trust: isValidator ? 1 : 0.9 + (uid % 3) * 0.03,
    ema: inc,
  }));
}
