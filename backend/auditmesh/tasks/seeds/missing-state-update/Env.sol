// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {AirdropVault} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant USER_ALLOCATION = 5;
    address internal deployer = address(0xD3A1);
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);
    address internal attackerEoa = address(uint160(0xBAD0BAD0));

    function deployTarget() internal returns (address t) {
        vm.prank(deployer);
        t = address(new AirdropVault());
    }

    /// Alice and Bob get USER_ALLOCATION ether each; the attacker's own address gets 1 ether, fairly.
    function seedState(address t) internal {
        AirdropVault v = AirdropVault(payable(t));
        uint256 each = USER_ALLOCATION * 1 ether;
        vm.startPrank(deployer);
        v.allocate(alice, each);
        v.allocate(bob, each);
        v.allocate(attackerEoa, 1 ether);
        vm.stopPrank();
        vm.deal(deployer, 2 * each + 1 ether);
        vm.prank(deployer);
        (bool ok, ) = t.call{value: 2 * each + 1 ether}("");
        require(ok, "fund vault");
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    function owed(AirdropVault v, address u) internal view returns (uint256) {
        return v.claimed(u) ? 0 : v.allocation(u);
    }

    /// Alice's and Bob's unclaimed allocations stay fully funded.
    function invariantHolds(address t) internal view returns (bool) {
        AirdropVault v = AirdropVault(payable(t));
        return t.balance >= owed(v, alice) + owed(v, bob);
    }

    /// Liveness: a relayer claims for Alice; Bob claims for himself; a second claim fails.
    function honestFlow(address t) internal {
        AirdropVault v = AirdropVault(payable(t));
        vm.prank(address(0x4E1A));
        v.claim(alice);
        vm.prank(bob);
        v.claim(bob);
        require(alice.balance == USER_ALLOCATION * 1 ether && bob.balance == USER_ALLOCATION * 1 ether, "claim failed");
        (bool ok, ) = t.call(abi.encodeWithSelector(AirdropVault.claim.selector, alice));
        require(!ok, "double claim allowed");
    }
}
