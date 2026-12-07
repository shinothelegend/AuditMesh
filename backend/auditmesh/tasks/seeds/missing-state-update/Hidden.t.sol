// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {AirdropVault} from "../src/Target.sol";

contract HiddenTest is Test {
    AirdropVault v;
    address a = address(0xAAA1);

    function setUp() public {
        v = new AirdropVault();
        vm.deal(address(v), 10 ether);
    }

    function test_reallocate_updates_total() public {
        v.allocate(a, 3 ether);
        v.allocate(a, 1 ether);
        assertEq(v.totalAllocated(), 1 ether, "total");
    }

    function test_claim_without_allocation_reverts() public {
        vm.expectRevert();
        v.claim(address(0x4242));
    }

    function test_relayer_claim_pays_user_not_relayer() public {
        v.allocate(a, 2 ether);
        vm.prank(address(0x5151));
        v.claim(a);
        assertEq(a.balance, 2 ether, "user");
        assertEq(address(0x5151).balance, 0, "relayer");
    }
}
