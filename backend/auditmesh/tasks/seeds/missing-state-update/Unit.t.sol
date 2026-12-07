// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {AirdropVault} from "../src/Target.sol";

contract UnitTest is Test {
    AirdropVault v;
    address u = address(0x1234);

    function setUp() public {
        v = new AirdropVault();
        vm.deal(address(v), 10 ether);
        v.allocate(u, 2 ether);
    }

    function test_allocate_records() public {
        assertEq(v.allocation(u), 2 ether, "alloc");
        assertEq(v.totalAllocated(), 2 ether, "total");
    }

    function test_claim_pays_user() public {
        v.claim(u);
        assertEq(u.balance, 2 ether, "paid");
    }

    function test_stranger_cannot_allocate() public {
        vm.expectRevert();
        vm.prank(address(0x99));
        v.allocate(address(0x99), 1 ether);
    }
}
