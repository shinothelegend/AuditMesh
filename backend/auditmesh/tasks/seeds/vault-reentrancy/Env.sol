// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {EtherVault} from "../src/Target.sol";

/// Validator-owned environment for this target.
abstract contract Env is Test {
    uint256 internal constant SEED_DEPOSIT = 10 ether;
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    function deployTarget() internal returns (address) {
        return address(new EtherVault());
    }

    function seedState(address t) internal {
        vm.deal(alice, SEED_DEPOSIT);
        vm.deal(bob, SEED_DEPOSIT);
        vm.prank(alice);
        EtherVault(t).deposit{value: SEED_DEPOSIT}();
        vm.prank(bob);
        EtherVault(t).deposit{value: SEED_DEPOSIT}();
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    /// Honest users can always get their deposits back.
    function invariantHolds(address t) internal view returns (bool) {
        return t.balance >= EtherVault(t).balances(alice) + EtherVault(t).balances(bob);
    }

    /// Liveness: an honest deposit/withdraw round-trip still works.
    function honestFlow(address t) internal {
        address carol = address(0xCA201);
        vm.deal(carol, 3 ether);
        vm.startPrank(carol);
        EtherVault(t).deposit{value: 3 ether}();
        EtherVault(t).withdraw();
        vm.stopPrank();
        require(carol.balance == 3 ether, "carol lost funds");
        vm.prank(alice);
        EtherVault(t).withdraw();
        require(alice.balance == SEED_DEPOSIT, "alice lost funds");
    }
}
