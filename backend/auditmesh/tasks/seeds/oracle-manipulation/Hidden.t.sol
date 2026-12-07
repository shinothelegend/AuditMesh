// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {SimpleToken, SpotPool, SpotLender} from "../src/Target.sol";

contract HiddenTest is Test {
    SimpleToken tok;
    SpotPool pool;
    SpotLender l;
    address u = address(0x6666);

    function setUp() public {
        vm.deal(address(this), 100 ether);
        tok = new SimpleToken(1_000_000 ether);
        pool = new SpotPool(tok);
        l = new SpotLender(tok, pool);
        tok.approve(address(pool), 10_000 ether);
        pool.seed{value: 10 ether}(10_000 ether);
        (bool ok, ) = address(l).call{value: 20 ether}("");
        require(ok);
        tok.transfer(u, 4_000 ether);
        vm.prank(u);
        tok.approve(address(l), type(uint256).max);
    }

    function test_cannot_withdraw_collateral_backing_debt() public {
        vm.startPrank(u);
        l.depositCollateral(2_000 ether);
        l.borrow(1 ether);
        vm.expectRevert();
        l.withdrawCollateral(2_000 ether);
        vm.stopPrank();
    }

    function test_two_borrows_accumulate() public {
        vm.startPrank(u);
        l.depositCollateral(4_000 ether);
        l.borrow(1 ether);
        l.borrow(1.5 ether);
        vm.stopPrank();
        assertEq(l.totalDebt(), 2.5 ether, "total debt");
    }

    function test_pool_swaps_still_work() public {
        vm.deal(u, 1 ether);
        vm.prank(u);
        uint256 out = pool.swapEthForToken{value: 1 ether}();
        assertTrue(out > 0, "swap");
    }
}
