// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {SmartWallet} from "../src/Target.sol";

contract HiddenTest is Test {
    SmartWallet w;
    address o = address(0x0C0C);

    function setUp() public {
        w = new SmartWallet();
        w.initialize(o, 2 ether);
        vm.deal(address(w), 10 ether);
    }

    function test_over_limit_reverts() public {
        vm.expectRevert();
        vm.prank(o);
        w.sendFunds(payable(address(0x7)), 2 ether + 1);
    }

    function test_receives_eth() public {
        vm.deal(address(0x8888), 1 ether);
        vm.prank(address(0x8888));
        (bool ok, ) = address(w).call{value: 1 ether}("");
        assertTrue(ok, "receive");
        assertEq(address(w).balance, 11 ether, "balance");
    }

    function test_zero_owner_rejected() public {
        SmartWallet fresh = new SmartWallet();
        vm.expectRevert();
        fresh.initialize(address(0), 1 ether);
    }
}
