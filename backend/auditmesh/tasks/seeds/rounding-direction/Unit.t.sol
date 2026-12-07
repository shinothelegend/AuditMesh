// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {YieldVault} from "../src/Target.sol";

contract UnitTest is Test {
    YieldVault v;
    address u = address(0x1234);

    function setUp() public {
        v = new YieldVault();
        vm.deal(u, 10 ether);
    }

    function test_first_deposit_mints_one_to_one() public {
        vm.prank(u);
        v.deposit{value: 2 ether}();
        assertEq(v.shares(u), 2 ether, "shares");
    }

    function test_redeem_all_returns_deposit() public {
        vm.startPrank(u);
        v.deposit{value: 2 ether}();
        v.redeem(2 ether);
        vm.stopPrank();
        assertEq(u.balance, 10 ether, "refund");
    }

    function test_withdraw_by_amount() public {
        vm.startPrank(u);
        v.deposit{value: 4 ether}();
        v.withdraw(1 ether);
        vm.stopPrank();
        assertEq(v.shares(u), 3 ether, "burned");
        assertEq(u.balance, 7 ether, "paid");
    }
}
