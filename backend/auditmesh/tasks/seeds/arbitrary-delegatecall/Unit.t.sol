// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {PluginWallet} from "../src/Target.sol";

contract Echo {
    function echo(uint256 x) external pure returns (uint256) { return x; }
}

contract UnitTest is Test {
    PluginWallet w;
    Echo e;

    function setUp() public {
        w = new PluginWallet();
        e = new Echo();
        vm.deal(address(w), 5 ether);
    }

    function test_owner_is_deployer() public {
        assertEq(w.owner(), address(this), "owner");
    }

    function test_owner_approves_and_anyone_runs() public {
        w.setPlugin(address(e), true);
        vm.prank(address(0x77));
        bytes memory r = w.runPlugin(address(e), abi.encodeWithSelector(Echo.echo.selector, 7));
        assertEq(abi.decode(r, (uint256)), 7, "echo");
    }

    function test_stranger_cannot_withdraw() public {
        vm.expectRevert();
        vm.prank(address(0x77));
        w.withdraw(payable(address(0x77)), 1 ether);
    }
}
