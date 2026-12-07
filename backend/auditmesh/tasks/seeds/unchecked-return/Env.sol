// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {LegacyToken, TokenEscrow} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant SEED_TOKENS = 500;
    LegacyToken internal tok;
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    function deployTarget() internal returns (address) {
        tok = new LegacyToken(1_000_000 ether);
        return address(new TokenEscrow(tok));
    }

    function seedState(address t) internal {
        tok.transfer(alice, SEED_TOKENS * 1 ether);
        tok.transfer(bob, SEED_TOKENS * 1 ether);
        vm.startPrank(alice);
        tok.approve(t, type(uint256).max);
        TokenEscrow(t).depositTokens(SEED_TOKENS * 1 ether);
        vm.stopPrank();
        vm.startPrank(bob);
        tok.approve(t, type(uint256).max);
        TokenEscrow(t).depositTokens(SEED_TOKENS * 1 ether);
        vm.stopPrank();
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return tok.balanceOf(t);
    }

    function invariantHolds(address t) internal view returns (bool) {
        TokenEscrow e = TokenEscrow(t);
        return tok.balanceOf(t) >= e.credits(alice) + e.credits(bob);
    }

    function honestFlow(address t) internal {
        address carol = address(0xCA201);
        tok.transfer(carol, 50 ether);
        vm.startPrank(carol);
        tok.approve(t, type(uint256).max);
        TokenEscrow(t).depositTokens(50 ether);
        TokenEscrow(t).withdrawTokens(50 ether);
        vm.stopPrank();
        require(tok.balanceOf(carol) == 50 ether, "carol lost tokens");
        vm.prank(alice);
        TokenEscrow(t).withdrawTokens(SEED_TOKENS * 1 ether);
        require(tok.balanceOf(alice) == SEED_TOKENS * 1 ether, "alice lost tokens");
    }
}
