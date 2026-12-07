// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {YieldVault} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant YIELD_MULTIPLE = 10;
    address internal alice = address(0xA11CE);
    uint256 internal seedPrice;

    function deployTarget() internal returns (address) {
        return address(new YieldVault());
    }

    /// Alice deposits 1 ether, then yield lifts the share price to YIELD_MULTIPLE wei per share.
    function seedState(address t) internal {
        YieldVault v = YieldVault(payable(t));
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        v.deposit{value: 1 ether}();
        vm.deal(address(0x71E1D), (YIELD_MULTIPLE - 1) * 1 ether);
        vm.prank(address(0x71E1D));
        (bool ok, ) = t.call{value: (YIELD_MULTIPLE - 1) * 1 ether}("");
        require(ok, "yield");
        seedPrice = price(t);
    }

    function price(address t) internal view returns (uint256) {
        YieldVault v = YieldVault(payable(t));
        return v.totalShares() == 0 ? type(uint256).max : v.totalAssets() * 1e18 / v.totalShares();
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    /// Assets only leave in exchange for shares: the share price never falls.
    function invariantHolds(address t) internal view returns (bool) {
        return price(t) >= seedPrice;
    }

    /// Liveness: a new user deposits, withdraws part by amount, redeems the rest; Alice withdraws.
    function honestFlow(address t) internal {
        YieldVault v = YieldVault(payable(t));
        address carol = address(0xCA201);
        vm.deal(carol, 5 ether);
        vm.startPrank(carol);
        v.deposit{value: 5 ether}();
        v.withdraw(2 ether);
        v.redeem(v.shares(carol));
        vm.stopPrank();
        require(carol.balance >= 5 ether - 1e9, "carol lost funds");
        vm.prank(alice);
        v.withdraw(3 ether);
        require(alice.balance == 3 ether, "alice withdraw");
    }
}
