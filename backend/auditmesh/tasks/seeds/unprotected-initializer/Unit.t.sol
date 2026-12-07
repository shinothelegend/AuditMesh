// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {SmartWallet} from "../src/Target.sol";

contract UnitTest is Test {
    SmartWallet w;
    address o = address(0x0B0B);

    function setUp() public {
        w = new SmartWallet();
        w.initialize(o, 3 ether);
        vm.deal(address(w), 10 ether);
    }

    function test_initialize_sets_owner_and_limit() public {
        assertEq(w.owner(), o, "owner");
        assertEq(w.sendLimit(), 3 ether, "limit");
        assertTrue(w.initialized(), "flag");
    }

    function test_owner_can_send_within_limit() public {
        vm.prank(o);
        w.sendFunds(payable(address(0x7777)), 3 ether);
        assertEq(address(0x7777).balance, 3 ether, "paid");
    }

    function test_stranger_cannot_send() public {
        vm.expectRevert();
        vm.prank(address(0x5555));
        w.sendFunds(payable(address(0x5555)), 1 ether);
    }
}
