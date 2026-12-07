// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {LegacyToken, TokenEscrow} from "../src/Target.sol";

contract UnitTest is Test {
    LegacyToken tok;
    TokenEscrow e;
    address u = address(0x1234);

    function setUp() public {
        tok = new LegacyToken(1_000 ether);
        e = new TokenEscrow(tok);
        tok.transfer(u, 100 ether);
        vm.prank(u);
        tok.approve(address(e), type(uint256).max);
    }

    function test_deposit_credits() public {
        vm.prank(u);
        e.depositTokens(40 ether);
        assertEq(e.credits(u), 40 ether, "credit");
        assertEq(tok.balanceOf(address(e)), 40 ether, "held");
    }

    function test_withdraw_returns_tokens() public {
        vm.startPrank(u);
        e.depositTokens(40 ether);
        e.withdrawTokens(15 ether);
        vm.stopPrank();
        assertEq(tok.balanceOf(u), 75 ether, "returned");
    }

    function test_overdraw_reverts() public {
        vm.startPrank(u);
        e.depositTokens(10 ether);
        vm.expectRevert();
        e.withdrawTokens(11 ether);
        vm.stopPrank();
    }
}
