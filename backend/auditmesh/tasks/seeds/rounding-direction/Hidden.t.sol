// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {YieldVault} from "../src/Target.sol";

contract HiddenTest is Test {
    YieldVault v;
    address a = address(0xAAA1);
    address b = address(0xBBB1);

    function setUp() public {
        v = new YieldVault();
        vm.deal(a, 10 ether);
        vm.deal(b, 10 ether);
    }

    function test_yield_accrues_to_holders() public {
        vm.prank(a);
        v.deposit{value: 2 ether}();
        vm.deal(address(this), 2 ether);
        (bool ok, ) = address(v).call{value: 2 ether}("");
        assertTrue(ok, "yield");
        vm.prank(a);
        v.redeem(2 ether);
        assertEq(a.balance, 12 ether, "a got yield");
    }

    function test_second_depositor_fair_shares() public {
        vm.prank(a);
        v.deposit{value: 2 ether}();
        vm.prank(b);
        v.deposit{value: 4 ether}();
        assertEq(v.shares(b), 4 ether, "b shares");
    }

    function test_cannot_withdraw_more_than_owned() public {
        vm.prank(a);
        v.deposit{value: 1 ether}();
        vm.expectRevert();
        vm.prank(b);
        v.withdraw(1 ether);
    }
}
