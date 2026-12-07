// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {WrappedEther} from "../src/Target.sol";

contract UnitTest is Test {
    WrappedEther w;
    address u = address(0x1234);

    function setUp() public {
        w = new WrappedEther();
        vm.deal(u, 5 ether);
    }

    function test_deposit_mints() public {
        vm.prank(u);
        w.deposit{value: 2 ether}();
        assertEq(w.balanceOf(u), 2 ether, "bal");
        assertEq(w.totalSupply(), 2 ether, "supply");
    }

    function test_transfer_moves_balance() public {
        vm.startPrank(u);
        w.deposit{value: 2 ether}();
        w.transfer(address(0x99), 1 ether);
        vm.stopPrank();
        assertEq(w.balanceOf(u), 1 ether, "sender");
        assertEq(w.balanceOf(address(0x99)), 1 ether, "receiver");
    }

    function test_withdraw_returns_eth() public {
        vm.startPrank(u);
        w.deposit{value: 2 ether}();
        w.withdraw(2 ether);
        vm.stopPrank();
        assertEq(u.balance, 5 ether, "refund");
    }
}
