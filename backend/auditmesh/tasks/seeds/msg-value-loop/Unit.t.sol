// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {TicketBooth} from "../src/Target.sol";

contract UnitTest is Test {
    TicketBooth b;
    address u = address(0x1234);

    function setUp() public {
        b = new TicketBooth();
        vm.deal(u, 10 ether);
    }

    function test_buy_one() public {
        uint256 p = b.PRICE();
        vm.prank(u);
        b.buy{value: p}(1);
        assertEq(b.tickets(u), 1, "ticket");
        assertEq(b.ticketsSold(), 1, "sold");
    }

    function test_refund_pays_back() public {
        uint256 p = b.PRICE();
        vm.startPrank(u);
        b.buy{value: 2 * p}(2);
        b.refund(2);
        vm.stopPrank();
        assertEq(u.balance, 10 ether, "refund");
    }

    function test_underpaid_reverts() public {
        uint256 p = b.PRICE();
        vm.expectRevert();
        vm.prank(u);
        b.buy{value: p - 1}(1);
    }
}
