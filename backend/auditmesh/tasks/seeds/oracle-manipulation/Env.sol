// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {SimpleToken, SpotPool, SpotLender} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant LENDER_LIQUIDITY = 30 ether;
    uint256 internal constant FAIR_PRICE = 1e15; // 0.001 ETH per token
    SimpleToken internal tok;
    SpotPool internal pool;

    function deployTarget() internal returns (address) {
        tok = new SimpleToken(1_000_000 ether);
        pool = new SpotPool(tok);
        return address(new SpotLender(tok, pool));
    }

    function seedState(address t) internal {
        vm.deal(address(this), 100 ether);
        tok.approve(address(pool), 10_000 ether);
        pool.seed{value: 10 ether}(10_000 ether);
        (bool ok, ) = t.call{value: LENDER_LIQUIDITY}("");
        require(ok, "fund lender");
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    function invariantHolds(address t) internal view returns (bool) {
        SpotLender l = SpotLender(payable(t));
        return l.totalDebt() <= l.totalCollateral() * FAIR_PRICE / 1e18 * 75 / 100;
    }

    /// Liveness: an honest user borrows at a fair price, repays, and withdraws.
    function honestFlow(address t) internal {
        SpotLender l = SpotLender(payable(t));
        address u = address(0x5EED);
        tok.transfer(u, 2_000 ether);
        vm.startPrank(u);
        tok.approve(t, 2_000 ether);
        l.depositCollateral(2_000 ether);
        l.borrow(1 ether);
        require(u.balance == 1 ether, "borrow failed");
        l.repay{value: 1 ether}();
        l.withdrawCollateral(2_000 ether);
        vm.stopPrank();
        require(tok.balanceOf(u) == 2_000 ether, "collateral stuck");
    }
}
