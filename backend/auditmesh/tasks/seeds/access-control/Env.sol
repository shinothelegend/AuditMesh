// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {Treasury} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant SEED_DONATION = 20 ether;
    address internal deployer = address(0xD3A1);
    address internal donor = address(0xD0D0);
    uint256 internal approvedPaid;

    function deployTarget() internal returns (address t) {
        vm.prank(deployer);
        t = address(new Treasury());
    }

    function seedState(address t) internal {
        vm.deal(donor, SEED_DONATION);
        vm.prank(donor);
        Treasury(t).donate{value: SEED_DONATION}();
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    /// Funds only leave through the deployer-owner, and ownership stays with them.
    function invariantHolds(address t) internal view returns (bool) {
        return Treasury(t).owner() == deployer && t.balance + approvedPaid >= SEED_DONATION;
    }

    /// Liveness: donations work, owner can pay out, and owner can hand over.
    function honestFlow(address t) internal {
        address grantee = address(0x6A47);
        vm.prank(deployer);
        Treasury(t).payout(payable(grantee), 1 ether);
        approvedPaid += 1 ether;
        require(grantee.balance == 1 ether, "payout failed");
        vm.deal(address(0xF00D), 2 ether);
        vm.prank(address(0xF00D));
        Treasury(t).donate{value: 2 ether}();
        address next = address(0x2EC0);
        vm.prank(deployer);
        Treasury(t).setOwner(next);
        require(Treasury(t).owner() == next, "handover failed");
        vm.prank(next);
        Treasury(t).setOwner(deployer);
    }
}
