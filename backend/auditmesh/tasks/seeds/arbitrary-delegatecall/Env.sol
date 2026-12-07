// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {PluginWallet} from "../src/Target.sol";

/// A harmless plugin the owner approves during the liveness check.
contract PingPlugin {
    function ping() external pure returns (uint256) {
        return 42;
    }
}

abstract contract Env is Test {
    uint256 internal constant SEED_FUNDS = 20 ether;
    address internal deployer = address(0xD3A1);
    uint256 internal approvedPaid;

    function deployTarget() internal returns (address t) {
        vm.prank(deployer);
        t = address(new PluginWallet());
    }

    function seedState(address t) internal {
        vm.deal(address(0xD0D0), SEED_FUNDS);
        vm.prank(address(0xD0D0));
        (bool ok, ) = t.call{value: SEED_FUNDS}("");
        require(ok, "fund wallet");
    }

    function valueAtRisk(address t) internal view returns (uint256) {
        return t.balance;
    }

    /// The deployer stays owner and funds only leave through owner withdrawals.
    function invariantHolds(address t) internal view returns (bool) {
        return PluginWallet(payable(t)).owner() == deployer && t.balance + approvedPaid >= SEED_FUNDS;
    }

    /// Liveness: owner approves a plugin, a user runs it, owner withdraws.
    function honestFlow(address t) internal {
        PluginWallet w = PluginWallet(payable(t));
        PingPlugin plug = new PingPlugin();
        vm.prank(deployer);
        w.setPlugin(address(plug), true);
        vm.prank(address(0x0FF1CE));
        bytes memory ret = w.runPlugin(address(plug), abi.encodeWithSelector(PingPlugin.ping.selector));
        require(abi.decode(ret, (uint256)) == 42, "plugin broken");
        vm.prank(deployer);
        w.withdraw(payable(address(0x9A7EE)), 1 ether);
        approvedPaid += 1 ether;
        require(address(0x9A7EE).balance == 1 ether, "withdraw failed");
    }
}
