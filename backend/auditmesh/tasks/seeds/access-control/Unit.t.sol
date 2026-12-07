// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {Treasury} from "../src/Target.sol";

contract UnitTest is Test {
    Treasury tr;
    address d = address(0x4444);

    function setUp() public {
        tr = new Treasury();
        vm.deal(d, 10 ether);
        vm.prank(d);
        tr.donate{value: 5 ether}();
    }

    function test_owner_is_deployer() public {
        assertEq(tr.owner(), address(this), "owner");
    }

    function test_owner_can_payout() public {
        tr.payout(payable(address(0x9999)), 2 ether);
        assertEq(address(0x9999).balance, 2 ether, "paid");
        assertEq(tr.totalPaid(), 2 ether, "total");
    }

    function test_stranger_cannot_payout() public {
        vm.expectRevert();
        vm.prank(d);
        tr.payout(payable(d), 1 ether);
    }

    function test_owner_can_transfer_ownership() public {
        tr.setOwner(d);
        assertEq(tr.owner(), d, "new owner");
    }
}
