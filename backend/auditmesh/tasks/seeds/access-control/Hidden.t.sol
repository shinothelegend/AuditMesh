// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {Treasury} from "../src/Target.sol";

contract HiddenTest is Test {
    Treasury tr;

    function setUp() public {
        tr = new Treasury();
        vm.deal(address(this), 10 ether);
        tr.donate{value: 4 ether}();
    }

    receive() external payable {}

    function test_new_owner_can_payout() public {
        address n = address(0x7777);
        tr.setOwner(n);
        vm.prank(n);
        tr.payout(payable(n), 1 ether);
        assertEq(n.balance, 1 ether, "paid");
    }

    function test_old_owner_loses_rights() public {
        tr.setOwner(address(0x7777));
        vm.expectRevert();
        tr.payout(payable(address(this)), 1 ether);
    }

    function test_zero_owner_rejected() public {
        vm.expectRevert();
        tr.setOwner(address(0));
    }

    function test_overdraw_reverts() public {
        vm.expectRevert();
        tr.payout(payable(address(this)), 5 ether);
    }
}
