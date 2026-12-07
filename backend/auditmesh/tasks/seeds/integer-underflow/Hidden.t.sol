// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {WrappedEther} from "../src/Target.sol";

contract HiddenTest is Test {
    WrappedEther w;
    address a = address(0xAAA1);

    function setUp() public {
        w = new WrappedEther();
        vm.deal(a, 10 ether);
    }

    function test_self_transfer_keeps_balance() public {
        vm.startPrank(a);
        w.deposit{value: 4 ether}();
        w.transfer(a, 3 ether);
        vm.stopPrank();
        assertEq(w.balanceOf(a), 4 ether, "self");
    }

    function test_overdraw_withdraw_reverts() public {
        vm.prank(a);
        w.deposit{value: 1 ether}();
        vm.expectRevert();
        vm.prank(a);
        w.withdraw(2 ether);
    }

    function test_zero_transfer_ok() public {
        vm.prank(a);
        assertTrue(w.transfer(address(0x5), 0), "zero");
    }
}
