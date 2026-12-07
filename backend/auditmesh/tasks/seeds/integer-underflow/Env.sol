// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {WrappedEther} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant SEED_DEPOSIT = 10 ether;
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    function deployTarget() internal returns (address) {
        return address(new WrappedEther());
    }

    function seedState(address t) internal {
        vm.deal(alice, SEED_DEPOSIT);
        vm.deal(bob, SEED_DEPOSIT);
        vm.prank(alice);
        WrappedEther(t).deposit{value: SEED_DEPOSIT}();
        vm.prank(bob);
        WrappedEther(t).deposit{value: SEED_DEPOSIT}();
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    /// Every honest holder's tokens stay fully backed by ETH.
    function invariantHolds(address t) internal view returns (bool) {
        WrappedEther w = WrappedEther(t);
        return t.balance >= w.balanceOf(alice) + w.balanceOf(bob);
    }

    /// Liveness: deposit, transfer, withdraw on both sides.
    function honestFlow(address t) internal {
        WrappedEther w = WrappedEther(t);
        address carol = address(0xCA201);
        address dave = address(0xDA7E);
        vm.deal(carol, 3 ether);
        vm.startPrank(carol);
        w.deposit{value: 3 ether}();
        w.transfer(dave, 1 ether);
        w.withdraw(2 ether);
        vm.stopPrank();
        vm.prank(dave);
        w.withdraw(1 ether);
        require(carol.balance == 2 ether && dave.balance == 1 ether, "funds lost");
    }
}
