// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {EtherVault} from "../src/Target.sol";

contract UnitTest is Test {
    EtherVault v;
    address u = address(0x1234);

    function setUp() public {
        v = new EtherVault();
        vm.deal(u, 5 ether);
    }

    function test_deposit_credits_balance() public {
        vm.prank(u);
        v.deposit{value: 2 ether}();
        assertEq(v.balances(u), 2 ether, "balance");
        assertEq(v.totalDeposits(), 2 ether, "total");
    }

    function test_withdraw_returns_funds() public {
        vm.startPrank(u);
        v.deposit{value: 2 ether}();
        v.withdraw();
        vm.stopPrank();
        assertEq(u.balance, 5 ether, "refund");
        assertEq(v.balances(u), 0, "zeroed");
    }

    function test_withdraw_without_balance_reverts() public {
        vm.expectRevert();
        vm.prank(u);
        v.withdraw();
    }
}
