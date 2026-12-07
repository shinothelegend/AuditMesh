// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {PluginWallet} from "../src/Target.sol";

contract Echo2 {
    function echo(uint256 x) external pure returns (uint256) { return x + 1; }
}

contract HiddenTest is Test {
    PluginWallet w;

    function setUp() public {
        w = new PluginWallet();
        vm.deal(address(w), 5 ether);
    }

    function test_stranger_cannot_set_plugin() public {
        vm.expectRevert();
        vm.prank(address(0x77));
        w.setPlugin(address(0x1), true);
    }

    function test_owner_withdraws() public {
        w.withdraw(payable(address(0x88)), 2 ether);
        assertEq(address(0x88).balance, 2 ether, "paid");
    }

    function test_revoked_plugin_flag() public {
        Echo2 e = new Echo2();
        w.setPlugin(address(e), true);
        w.setPlugin(address(e), false);
        assertTrue(!w.approvedPlugin(address(e)), "revoked");
    }
}
