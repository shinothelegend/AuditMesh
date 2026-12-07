// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {LegacyToken, TokenEscrow} from "../src/Target.sol";

contract HiddenTest is Test {
    LegacyToken tok;
    TokenEscrow e;
    address a = address(0xAAA1);
    address b = address(0xBBB1);

    function setUp() public {
        tok = new LegacyToken(1_000 ether);
        e = new TokenEscrow(tok);
        tok.transfer(a, 100 ether);
        tok.transfer(b, 100 ether);
        vm.prank(a);
        tok.approve(address(e), type(uint256).max);
        vm.prank(b);
        tok.approve(address(e), type(uint256).max);
    }

    function test_users_isolated() public {
        vm.prank(a); e.depositTokens(30 ether);
        vm.prank(b); e.depositTokens(70 ether);
        vm.prank(a); e.withdrawTokens(30 ether);
        assertEq(e.credits(b), 70 ether, "b");
        assertEq(tok.balanceOf(address(e)), 70 ether, "held");
    }

    function test_full_round_trip_many() public {
        vm.startPrank(a);
        e.depositTokens(10 ether);
        e.depositTokens(20 ether);
        e.withdrawTokens(30 ether);
        vm.stopPrank();
        assertEq(tok.balanceOf(a), 100 ether, "a whole");
    }
}
