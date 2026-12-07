// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {TicketBooth} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant SEED_TICKETS = 10;
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    function deployTarget() internal returns (address) {
        return address(new TicketBooth());
    }

    function seedState(address t) internal {
        TicketBooth b = TicketBooth(t);
        uint256 cost = SEED_TICKETS * b.PRICE();
        vm.deal(alice, cost);
        vm.deal(bob, cost);
        vm.prank(alice);
        b.buy{value: cost}(SEED_TICKETS);
        vm.prank(bob);
        b.buy{value: cost}(SEED_TICKETS);
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    /// Every sold ticket stays refundable: ETH held >= tickets sold x price.
    function invariantHolds(address t) internal view returns (bool) {
        TicketBooth b = TicketBooth(t);
        return t.balance >= b.ticketsSold() * b.PRICE();
    }

    /// Liveness: an honest buyer pays exactly, refunds one ticket, keeps the rest.
    function honestFlow(address t) internal {
        TicketBooth b = TicketBooth(t);
        address carol = address(0xCA201);
        uint256 p = b.PRICE();
        vm.deal(carol, 3 * p);
        vm.startPrank(carol);
        b.buy{value: 3 * p}(3);
        b.refund(1);
        vm.stopPrank();
        require(b.tickets(carol) == 2 && carol.balance == p, "buyer flow broken");
        vm.prank(alice);
        b.refund(SEED_TICKETS);
        require(alice.balance == SEED_TICKETS * p, "alice refund");
    }
}
