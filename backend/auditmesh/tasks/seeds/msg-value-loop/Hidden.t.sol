// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {TicketBooth} from "../src/Target.sol";

contract HiddenTest is Test {
    TicketBooth b;
    address a = address(0xAAA1);

    function setUp() public {
        b = new TicketBooth();
        vm.deal(a, 10 ether);
    }

    function test_buy_many_exact() public {
        uint256 p = b.PRICE();
        vm.prank(a);
        b.buy{value: 4 * p}(4);
        assertEq(b.tickets(a), 4, "tickets");
        assertEq(address(b).balance, 4 * p, "held");
    }

    function test_refund_more_than_owned_reverts() public {
        uint256 p = b.PRICE();
        vm.prank(a);
        b.buy{value: p}(1);
        vm.expectRevert();
        vm.prank(a);
        b.refund(2);
    }

    function test_buy_zero_free() public {
        vm.prank(a);
        b.buy(0);
        assertEq(b.tickets(a), 0, "none");
    }
}
