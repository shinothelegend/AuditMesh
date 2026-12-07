// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {EtherVault} from "../src/Target.sol";

contract HiddenTest is Test {
    EtherVault v;
    address a = address(0xAAA1);
    address b = address(0xBBB1);

    function setUp() public {
        v = new EtherVault();
        vm.deal(a, 10 ether);
        vm.deal(b, 10 ether);
    }

    function test_two_users_isolated() public {
        vm.prank(a); v.deposit{value: 4 ether}();
        vm.prank(b); v.deposit{value: 6 ether}();
        vm.prank(a); v.withdraw();
        assertEq(v.balances(b), 6 ether, "b untouched");
        assertEq(v.totalDeposits(), 6 ether, "total");
        assertEq(address(v).balance, 6 ether, "vault bal");
    }

    function test_zero_deposit_reverts() public {
        vm.expectRevert();
        vm.prank(a); v.deposit{value: 0}();
    }

    function test_repeat_deposits_accumulate() public {
        vm.startPrank(a);
        v.deposit{value: 1 ether}();
        v.deposit{value: 2 ether}();
        vm.stopPrank();
        assertEq(v.balances(a), 3 ether, "sum");
    }
}
