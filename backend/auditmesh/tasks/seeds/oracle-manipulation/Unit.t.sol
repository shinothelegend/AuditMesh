// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {SimpleToken, SpotPool, SpotLender} from "../src/Target.sol";

contract UnitTest is Test {
    SimpleToken tok;
    SpotPool pool;
    SpotLender l;
    address u = address(0x3333);

    function setUp() public {
        vm.deal(address(this), 100 ether);
        tok = new SimpleToken(1_000_000 ether);
        pool = new SpotPool(tok);
        l = new SpotLender(tok, pool);
        tok.approve(address(pool), 10_000 ether);
        pool.seed{value: 10 ether}(10_000 ether);
        (bool ok, ) = address(l).call{value: 20 ether}("");
        require(ok);
        tok.transfer(u, 1_000 ether);
        vm.prank(u);
        tok.approve(address(l), type(uint256).max);
    }

    function test_borrow_within_ltv() public {
        vm.startPrank(u);
        l.depositCollateral(1_000 ether);
        l.borrow(0.7 ether);
        vm.stopPrank();
        assertEq(l.debt(u), 0.7 ether, "debt");
    }

    function test_borrow_over_ltv_reverts() public {
        vm.startPrank(u);
        l.depositCollateral(1_000 ether);
        vm.expectRevert();
        l.borrow(0.8 ether);
        vm.stopPrank();
    }

    function test_repay_and_withdraw() public {
        vm.deal(u, 1 ether);
        vm.startPrank(u);
        l.depositCollateral(1_000 ether);
        l.borrow(0.5 ether);
        l.repay{value: 0.5 ether}();
        l.withdrawCollateral(1_000 ether);
        vm.stopPrank();
        assertEq(tok.balanceOf(u), 1_000 ether, "returned");
    }
}
