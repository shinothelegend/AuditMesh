// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "amtest/Test.sol";
import {SmartWallet} from "../src/Target.sol";

abstract contract Env is Test {
    uint256 internal constant SEED_FUNDS = 20 ether;
    address internal deployer = address(0xD3A1);
    address internal walletOwner = address(0x0A11);
    uint256 internal approvedPaid;

    function deployTarget() internal returns (address t) {
        vm.prank(deployer);
        t = address(new SmartWallet());
        vm.prank(deployer);
        SmartWallet(payable(t)).initialize(walletOwner, 5 ether);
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

    /// The configured owner keeps control and funds only leave through owner sends.
    function invariantHolds(address t) internal view returns (bool) {
        return SmartWallet(payable(t)).owner() == walletOwner && t.balance + approvedPaid >= SEED_FUNDS;
    }

    /// Liveness: the owner can send within the limit and the wallet still accepts ETH.
    function honestFlow(address t) internal {
        address payee = address(0x9A7EE);
        vm.prank(walletOwner);
        SmartWallet(payable(t)).sendFunds(payable(payee), 2 ether);
        approvedPaid += 2 ether;
        require(payee.balance == 2 ether, "send failed");
        vm.deal(address(0xF00D), 1 ether);
        vm.prank(address(0xF00D));
        (bool ok, ) = t.call{value: 1 ether}("");
        require(ok, "deposit failed");
    }
}
